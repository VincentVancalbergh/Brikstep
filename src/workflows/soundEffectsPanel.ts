/**
 * The Sound Effects workflow tab (README: "Sound Effect Generation").
 *
 * The user ticks sound effects of entities and runs two steps for all of them at once:
 *   1. prompts - a text model describes how each sound effect sounds, and how long it lasts,
 *   2. sounds  - Stable Audio 3 in ComfyUI (or the user's own workflow, see imageSteps.ts) makes
 *                several sounds from each prompt, from which the user picks one.
 *
 * Sounds are saved as WAV in assets/<entity id>/ next to the document, with the silence cut off.
 * After every single result the document is changed and saved, so a run that is cancelled or
 * crashes halfway keeps everything it finished. The logic is in src/pipeline/soundEffects.ts.
 */

import * as path from 'path';
import * as vscode from 'vscode';
import { DesignDocument, Entity } from '../model/designDocument';
import { depthFirst } from '../model/tree';
import { SoundEffectRef, SoundEffectsFromWebview, SoundEffectsToWebview, SoundEntityView } from '../shared/messages';
import { chooseDesignDocument, changeDesign, readDesign, openInGameDesign, rememberDocument } from '../gddFile';
import { fullPath } from '../linkedFiles';
import {
  DEFAULT_SECONDS, addSound, addSoundEffect, buildSoundRequest, chooseSound, readSoundReply, setSoundPrompt, setSoundSeconds,
  soundOf, soundPath, soundRows,
} from '../pipeline/soundEffects';
import { runBulk } from '../pipeline/bulk';
import { Backend, checkProvider, createBackend, unloadOllamaModels } from '../ai/operations';
import { ComfyClient, SOUND_END_TICK_SECONDS, buildSoundWorkflow } from '../ai/comfyui';
import { decodeFlac } from '../audio/flac';
import { cutEnd, encodeWav, secondsOf, trimSilence } from '../audio/wav';
import { PreparedStep, prepareStep, runStep } from './imageSteps';
import { ComfyError, errorMessage } from '../errors';
import { comfyuiHost, ollamaHost, operationSettings } from '../settings';
import { log, reportError } from '../report';
import { webviewHtml } from './webviewHtml';

/** How long one sound may take. The first one also loads the model. */
const SOUND_TIMEOUT_MS = 10 * 60 * 1000;

export class SoundEffectsPanel {
  private static current: SoundEffectsPanel | undefined;

  private document: vscode.TextDocument | undefined;
  private running = false;
  /** The last change to the document, finished or not (see run). */
  private lastChange: Promise<unknown> = Promise.resolve();
  private readonly disposables: vscode.Disposable[] = [];

  /** Opens the tab (or shows it if it is already open). */
  static async show(extensionUri: vscode.Uri): Promise<void> {
    if (SoundEffectsPanel.current) {
      SoundEffectsPanel.current.panel.reveal();
      return;
    }
    const panel = vscode.window.createWebviewPanel('brikstep.soundEffects', 'Sound Effects', vscode.ViewColumn.Active,
      { enableScripts: true, retainContextWhenHidden: true });
    SoundEffectsPanel.current = new SoundEffectsPanel(panel, extensionUri);
    const uri = await chooseDesignDocument({ ask: false });
    if (uri) { await SoundEffectsPanel.current.setDocument(uri); } else { await SoundEffectsPanel.current.sendState(); }
  }

  private constructor(private readonly panel: vscode.WebviewPanel, private readonly extensionUri: vscode.Uri) {
    panel.iconPath = new vscode.ThemeIcon('megaphone');
    this.setResourceRoots();
    panel.webview.html = webviewHtml(panel.webview, extensionUri, 'soundEffects', 'Sound Effects');
    this.disposables.push(
      panel.webview.onDidReceiveMessage((m: SoundEffectsFromWebview) => this.onMessage(m)),
      // Any change to the document (for example in the Game Design tab) refreshes the view.
      vscode.workspace.onDidChangeTextDocument(e => { if (e.document === this.document) { void this.sendState(); } }),
    );
    panel.onDidDispose(() => {
      SoundEffectsPanel.current = undefined;
      this.disposables.forEach(d => d.dispose());
    });
  }

  /** The webview may only load files from these folders: the extension's own, and the document's with the sounds. */
  private setResourceRoots(): void {
    const roots = [vscode.Uri.joinPath(this.extensionUri, 'out'), vscode.Uri.joinPath(this.extensionUri, 'media')];
    if (this.document) { roots.push(vscode.Uri.joinPath(this.document.uri, '..')); }
    this.panel.webview.options = { enableScripts: true, localResourceRoots: roots };
  }

  private async setDocument(uri: vscode.Uri): Promise<void> {
    this.document = await vscode.workspace.openTextDocument(uri);
    rememberDocument(uri);
    this.setResourceRoots();
    await this.sendState();
  }

  private post(message: SoundEffectsToWebview): void {
    void this.panel.webview.postMessage(message);
  }

  private status(kind: 'info' | 'error' | 'busy', message: string): void {
    this.post({ type: 'status', status: { kind, message } });
  }

  /** A location from the design document (relative to its folder, or full) as a file address. */
  private resolve(stored: string): vscode.Uri {
    return vscode.Uri.file(fullPath(this.document!.uri.fsPath, stored));
  }

  /** The current version of the design. @throws when the document cannot be read. */
  private design(): DesignDocument {
    if (!this.document) { throw new Error('No design document is open.'); }
    const read = readDesign(this.document);
    if ('error' in read) { throw read.error; }
    return read.design;
  }

  /** Sends the entities with their sound effects to the webview. */
  private async sendState(): Promise<void> {
    if (!this.document) {
      this.post({ type: 'noDocument', message: 'No design document is open.' });
      return;
    }
    const read = readDesign(this.document);
    if ('error' in read) {
      this.post({ type: 'noDocument', message: `The design document cannot be read: ${read.error.message}` });
      return;
    }
    const entities = depthFirst(read.design.entities);
    this.post({
      type: 'state',
      documentName: vscode.workspace.asRelativePath(this.document.uri),
      entities: await Promise.all(entities.map(e => this.entityView(e))),
      tree: entities.map(e => ({ id: e.id, name: e.name, parentId: e.parentId, type: e.visualType,
        text: [e.name, e.id, e.visualType ?? '', e.description, ...soundRows(e).map(r => r.name)].join('\n') })),
      running: this.running,
    });
  }

  private async entityView(e: Entity): Promise<SoundEntityView> {
    return {
      id: e.id,
      name: e.name,
      description: e.description,
      effects: await Promise.all(soundRows(e).map(async row => ({
        name: row.name,
        listed: row.listed,
        prompt: row.stored?.prompt ?? '',
        seconds: row.stored?.seconds ?? DEFAULT_SECONDS,
        sounds: await Promise.all((row.stored?.files ?? []).map(async f => ({
          path: f.value,
          uri: this.panel.webview.asWebviewUri(this.resolve(f.value)).toString(),
          chosen: f.chosen,
          missing: !await exists(this.resolve(f.value)),
        }))),
      }))),
    };
  }

  private async onMessage(message: SoundEffectsFromWebview): Promise<void> {
    try {
      switch (message.type) {
        case 'ready':
          await this.sendState();
          break;
        case 'chooseDocument': {
          const uri = await chooseDesignDocument({ ask: true });
          if (uri) { await this.setDocument(uri); }
          break;
        }
        case 'openGameDesign':
          if (this.document) { await openInGameDesign(this.document.uri); }
          break;
        case 'writePrompts':
          await this.writePrompts(message.effects);
          break;
        case 'run':
          await this.makeSounds(message.effects, Math.min(Math.max(1, Math.round(message.count) || 1), 8), message.trim);
          break;
        case 'editPrompt':
          await this.change(message.entityId, e => setSoundPrompt(e, message.name, message.value));
          break;
        case 'editSeconds':
          await this.change(message.entityId, e => setSoundSeconds(e, message.name, message.value));
          break;
        case 'addEffect':
          await this.change(message.entityId, e => addSoundEffect(e, message.name));
          break;
        case 'choose':
          await this.change(message.entityId, e => chooseSound(e, message.name, message.path, message.on));
          break;
        case 'revealFile':
          await vscode.commands.executeCommand('revealFileInOS', this.resolve(message.path));
          break;
      }
    } catch (error) {
      this.status('error', reportError(error, 'Sound Effects'));
    }
  }

  /** Changes one entity in the document and saves it. */
  private async change(entityId: string, fn: (entity: Entity) => void): Promise<void> {
    if (!this.document) { throw new Error('No design document is open.'); }
    const change = changeDesign(this.document, d => fn(findEntity(d, entityId)), { save: true });
    this.lastChange = change.catch(() => undefined);   // errors are reported by whoever asked for the change
    await change;
  }

  /** Step 1: a text model writes the prompt of every ticked sound effect that has none yet. */
  private async writePrompts(effects: SoundEffectRef[]): Promise<void> {
    await this.run(effects, {
      label: 'Writing prompts',
      skip: (entity, name) => soundOf(entity, name)?.prompt ? 'already has a prompt' : undefined,
      count: 1,
      prepare: async () => {
        await new ComfyClient(comfyuiHost()).free();
        const setting = operationSettings().describe_sound;
        // Check once, quickly, before the bulk run, instead of failing on every sound effect.
        await checkProvider(setting, ollamaHost());
        const backend = createBackend(setting, ollamaHost());
        return item => this.writePrompt(item, backend);
      },
    });
  }

  private async writePrompt(item: SoundEffectRef, backend: Backend): Promise<void> {
    const design = this.design();
    const { prompt, seconds } = readSoundReply(await backend.generate(buildSoundRequest(findEntity(design, item.entityId), item.name, design)));
    await this.change(item.entityId, e => {
      if (soundOf(e, item.name)?.prompt) { return; }   // the user typed one in the meantime
      setSoundPrompt(e, item.name, prompt);
      if (soundOf(e, item.name)?.seconds === undefined) { setSoundSeconds(e, item.name, seconds); }
    });
  }

  /** Step 2: makes `count` sounds for every ticked sound effect that has a prompt. */
  private async makeSounds(effects: SoundEffectRef[], count: number, trim: boolean): Promise<void> {
    await this.run(effects, {
      label: 'Making sounds',
      skip: (entity, name) => soundOf(entity, name)?.prompt ? undefined : 'needs a prompt',
      count,
      prepare: async () => {
        const comfy = new ComfyClient(comfyuiHost());
        const unloaded = await unloadOllamaModels(ollamaHost());
        if (unloaded.length > 0) { log(`Unloaded ${unloaded.join(', ')} from Ollama to free the graphics card.`); }
        if (!await comfy.isAvailable()) {
          throw new ComfyError(`ComfyUI is not reachable at ${comfyuiHost()}. Start ComfyUI, or change the address in the Brikstep settings.`);
        }
        const step = await prepareStep(comfy, 'generate_sound');
        if (step.custom) { log(`Using the custom workflow ${step.custom.path}.`); }
        return item => this.makeSound(item, comfy, step, trim);
      },
    });
  }

  /** Makes one sound, saves it as a WAV file, and adds it to the design document. */
  private async makeSound(item: SoundEffectRef, comfy: ComfyClient, step: PreparedStep, trim: boolean): Promise<void> {
    // Read just before it is used: the user may have changed the prompt during the run.
    const stored = soundOf(findEntity(this.design(), item.entityId), item.name);
    const prompt = stored?.prompt;
    if (!prompt) { throw new Error(`"${item.name}" has no prompt.`); }
    const seconds = stored.seconds ?? DEFAULT_SECONDS;
    const seed = Math.floor(Math.random() * 2147483647);
    const result = await runStep(comfy, step, { prompt, seconds }, seed,
      // The model was trained with the length written at the end of the prompt.
      () => buildSoundWorkflow(`${prompt.replace(/[.\s]+$/, '')}. Length: ${Math.ceil(seconds)} seconds`, seconds, seed, 'brikstep-sound', step.model), SOUND_TIMEOUT_MS);

    let data: Uint8Array = await comfy.download(result);
    let extension = path.extname(result.filename).toLowerCase();
    // ComfyUI saves FLAC, which not every game engine reads. Other kinds (from a custom workflow) are kept as they are.
    if (extension === '.flac') {
      const whole = decodeFlac(data);
      // What a custom workflow makes is not cut: only the built-in model is known to end with a tick.
      const sound = step.custom ? whole : cutEnd(whole, SOUND_END_TICK_SECONDS);
      const finished = trim ? trimSilence(sound) : sound;
      log(`Sound Effects: "${item.name}" is ${secondsOf(finished).toFixed(2)} s long.`);
      data = encodeWav(finished);
      extension = '.wav';
    }
    const target = soundPath(item.entityId, item.name, Date.now(), seed, extension);
    // workspace.fs.writeFile creates the missing folders as well.
    await vscode.workspace.fs.writeFile(this.resolve(target), data);
    await this.change(item.entityId, e => addSound(e, item.name, target));
  }

  /** Runs one step for the ticked sound effects, in bulk, with progress and a Cancel button. */
  private async run(effects: SoundEffectRef[], step: {
    label: string;
    /** Why a sound effect is left out, or undefined when it can be done. */
    skip: (entity: Entity, name: string) => string | undefined;
    /** How many results to make for each sound effect. */
    count: number;
    /** Gets ready (frees the graphics card, checks the server) and returns the function that makes one result. */
    prepare: () => Promise<(item: SoundEffectRef) => Promise<void>>;
  }): Promise<void> {
    // Pressing a button right after typing a prompt saves it and starts the run at the same moment.
    await this.lastChange;
    if (this.running) { this.status('info', 'A step is already running. Wait for it to finish or cancel it.'); return; }

    const design = this.design();
    const ready: SoundEffectRef[] = [];
    const skipped = new Map<string, string[]>();   // the reason, with the sound effects it is for
    for (const effect of effects) {
      const entity = design.entities.find(e => e.id === effect.entityId);
      if (!entity) { continue; }
      const reason = step.skip(entity, effect.name);
      if (reason) { skipped.set(reason, [...skipped.get(reason) ?? [], `${entity.name}: ${effect.name}`]); } else { ready.push(effect); }
    }
    const skippedText = [...skipped].map(([reason, names]) => `${names.length} skipped, ${reason} (${names.slice(0, 3).join(', ')}${names.length > 3 ? ', …' : ''})`).join('; ');
    if (ready.length === 0) {
      this.status('info', effects.length === 0 ? 'Tick one or more sound effects first.' : `Nothing to do: ${skippedText}.`);
      return;
    }

    // One item per result, so cancelling stops between two sounds.
    const items = ready.flatMap(e => Array.from({ length: step.count }, () => e));
    this.running = true;
    try {
      await this.sendState();
      this.status('busy', `${step.label}: ${items.length} for ${ready.length} sound effect(s)…`);
      log(`Sound Effects, ${step.label}: starting ${items.length} for ${ready.length} sound effect(s).`);
      const work = await step.prepare();
      const result = await vscode.window.withProgress(
        { location: vscode.ProgressLocation.Notification, title: `Sound Effects: ${step.label}`, cancellable: true },
        (progress, token) => runBulk(items, work, {
          isCancelled: () => token.isCancellationRequested,
          onProgress: (finished, total, item) => progress.report({ increment: 100 / total, message: `${finished} of ${total} done (last: ${item.name})` }),
        }));

      for (const failure of result.failed) { log(`${step.label} failed for ${failure.item.entityId}, "${failure.item.name}": ${errorMessage(failure.error)}`); }
      const parts = [`${step.label}: ${result.done.length} of ${items.length} done`];
      if (result.cancelled) { parts.push('cancelled; finished results were kept'); }
      if (skippedText) { parts.push(skippedText); }
      if (result.failed.length > 0) {
        parts.push(`${result.failed.length} failed`);
        this.status('error', `${parts.join('; ')}. First error: ${reportError(result.failed[0].error, 'Sound Effects')}`);
      } else {
        this.status('info', `${parts.join('; ')}.`);
      }
    } finally {
      this.running = false;
      await this.sendState();
    }
  }
}

function findEntity(design: DesignDocument, id: string): Entity {
  const entity = design.entities.find(e => e.id === id);
  if (!entity) { throw new Error(`The entity "${id}" no longer exists in the design document.`); }
  return entity;
}

async function exists(uri: vscode.Uri): Promise<boolean> {
  try { await vscode.workspace.fs.stat(uri); return true; } catch { return false; }
}
