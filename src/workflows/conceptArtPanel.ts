/**
 * The Concept art workflow tab (README: "Description-to-concept-art pipeline").
 *
 * The user selects entities and runs one step for all of them at once ("bulk"):
 *   1. prompts       - a text model (Ollama) writes image prompts from the entity descriptions,
 *   2. concept images - FLUX in ComfyUI draws concept art from the chosen prompts,
 *                       (each ComfyUI step can use the user's own workflow instead, see imageSteps.ts)
 *   3. crop          - done by hand in the tab: pick an image and draw a rectangle around the figure,
 *   4. T-poses       - Qwen-Image-Edit in ComfyUI redraws the cropped figure as a T-pose.
 *
 * Before a step starts, the other program is asked to free the graphics card (Ollama for image
 * steps, ComfyUI for the text step), so only one model is loaded during the whole step.
 *
 * Results go straight into the design document: after every single prompt or image the document is
 * changed and saved, so a run that is cancelled or crashes halfway keeps everything it finished.
 * Images are saved in an "assets/<entity id>" folder next to the document.
 */

import * as vscode from 'vscode';
import { DesignDocument, Entity, isGenerated } from '../model/designDocument';
import { ConceptFromWebview, ConceptToWebview, ConceptEntityView, ConceptStepId, ImageChoice } from '../shared/messages';
import { chooseDesignDocument, changeDesign, readDesign, openInGameDesign, rememberDocument } from '../gddFile';
import { webviewHtml } from './webviewHtml';
import {
  ensureState, addChoice, addPrompt, setPrompt, promptOf, chosenValue, setCrop, notReadyReason,
  buildPromptRequest, cleanPrompt, CONCEPT_STEPS, stepOptions, chooseOption, unchooseOption, linkedFilesOf, LINKED_TYPES, StepOption,
} from '../pipeline/conceptArt';
import { fullPath } from '../linkedFiles';
import * as path from 'path';
import { runBulk } from '../pipeline/bulk';
import { createBackend, unloadOllamaModels, checkProvider, Backend } from '../ai/operations';
import { ComfyClient, buildFluxWorkflow, buildTPoseWorkflow } from '../ai/comfyui';
import { ComfyFileRef } from '../ai/customWorkflow';
import { PreparedStep, prepareStep, runStep } from './imageSteps';
import { ComfyError, errorMessage } from '../errors';
import { comfyuiHost, ollamaHost, operationSettings } from '../settings';
import { log, reportError } from '../report';

/** How long one T-pose may take. The edit model is large, so the first image can take several minutes. */
const TPOSE_TIMEOUT_MS = 30 * 60 * 1000;

export class ConceptArtPanel {
  /** There is at most one concept art tab; opening it again brings the existing one to the front. */
  private static current: ConceptArtPanel | undefined;

  private document: vscode.TextDocument | undefined;
  private running = false;
  /** The latest change to the document; a run waits for it, see run(). */
  private lastChange: Promise<unknown> = Promise.resolve();
  /** The text of each linked Prompt file, by its stored path (read when the state is sent). */
  private promptTexts = new Map<string, string>();
  /** Folders outside the document's folder that hold linked images, which the webview may show. */
  private extraRoots: string[] = [];
  private readonly disposables: vscode.Disposable[] = [];

  /** Opens the tab (or shows it if it is already open). */
  static async show(extensionUri: vscode.Uri): Promise<void> {
    if (ConceptArtPanel.current) {
      ConceptArtPanel.current.panel.reveal();
      return;
    }
    // createWebviewPanel opens a new editor tab in the center that contains a webview.
    const panel = vscode.window.createWebviewPanel('brikstep.conceptArt', 'Concept art', vscode.ViewColumn.Active,
      { enableScripts: true, retainContextWhenHidden: true });
    ConceptArtPanel.current = new ConceptArtPanel(panel, extensionUri);
    const uri = await chooseDesignDocument({ ask: false });
    if (uri) { await ConceptArtPanel.current.setDocument(uri); } else { ConceptArtPanel.current.sendState(); }
  }

  private constructor(private readonly panel: vscode.WebviewPanel, private readonly extensionUri: vscode.Uri) {
    panel.iconPath = new vscode.ThemeIcon('paintcan');
    this.setResourceRoots();
    panel.webview.html = webviewHtml(panel.webview, extensionUri, 'conceptArt', 'Concept art');
    this.disposables.push(
      panel.webview.onDidReceiveMessage((m: ConceptFromWebview) => this.onMessage(m)),
      // Any change to the document (from the Game Design tab, a text edit or this tab) refreshes the view.
      vscode.workspace.onDidChangeTextDocument(e => { if (e.document === this.document) { this.sendState(); } }),
    );
    panel.onDidDispose(() => {
      ConceptArtPanel.current = undefined;
      this.disposables.forEach(d => d.dispose());
    });
  }

  /**
   * The webview may only load files from the folders listed here: the extension's own files and,
   * once a document is open, the document's folder (where the generated images are).
   */
  private setResourceRoots(): void {
    const roots = [vscode.Uri.joinPath(this.extensionUri, 'out'), vscode.Uri.joinPath(this.extensionUri, 'media')];
    if (this.document) { roots.push(this.folder()); }
    roots.push(...this.extraRoots.map(f => vscode.Uri.file(f)));
    this.panel.webview.options = { enableScripts: true, localResourceRoots: roots };
  }

  private async setDocument(uri: vscode.Uri): Promise<void> {
    this.document = await vscode.workspace.openTextDocument(uri);
    rememberDocument(uri);
    this.setResourceRoots();
    this.sendState();
  }

  /** The folder that contains the design document. */
  private folder(): vscode.Uri {
    return vscode.Uri.joinPath(this.document!.uri, '..');
  }

  private post(message: ConceptToWebview): void {
    void this.panel.webview.postMessage(message);
  }

  private status(kind: 'info' | 'error' | 'busy', message: string): void {
    this.post({ type: 'status', status: { kind, message } });
  }

  /**
   * Reads the linked Prompt files of every entity (a prompt is short, so larger files are left
   * out) and notes the folders of linked images outside the document's folder.
   */
  private async readLinkedFiles(design: DesignDocument): Promise<void> {
    const gdd = this.document!.uri.fsPath;
    const texts = new Map<string, string>();
    for (const file of design.entities.flatMap(e => linkedFilesOf(e, LINKED_TYPES.prompts))) {
      try {
        const bytes = await vscode.workspace.fs.readFile(vscode.Uri.file(fullPath(gdd, file.path)));
        const text = Buffer.from(bytes).toString('utf8').trim().replace(/\s*\n\s*/g, ' ');
        if (text && bytes.length < 4000) { texts.set(file.path, text); }
      } catch { /* a missing file is shown in red in the Game Design tab */ }
    }
    this.promptTexts = texts;
    const docFolder = path.dirname(gdd).toLowerCase() + path.sep;
    const folders = design.entities.flatMap(e => linkedFilesOf(e, [...LINKED_TYPES.conceptImages, ...LINKED_TYPES.tPoses]))
      .map(f => path.dirname(fullPath(gdd, f.path)))
      .filter(f => !(f.toLowerCase() + path.sep).startsWith(docFolder));
    const extra = [...new Set(folders)].sort();
    if (extra.join('|') !== this.extraRoots.join('|')) {
      this.extraRoots = extra;
      this.setResourceRoots();
    }
  }

  /** Sends the entities and their pipeline results to the webview. */
  private sendState(): void { void this.sendStateAsync(); }

  private async sendStateAsync(): Promise<void> {
    if (!this.document) {
      this.post({ type: 'noDocument', message: 'No design document is open.' });
      return;
    }
    const read = readDesign(this.document);
    if ('error' in read) {
      this.post({ type: 'noDocument', message: `The design document cannot be read: ${read.error.message}` });
      return;
    }
    await this.readLinkedFiles(read.design);
    this.post({
      type: 'state',
      documentName: vscode.workspace.asRelativePath(this.document.uri),
      // Entities of type None are grouping entries that are never generated.
      entities: read.design.entities.filter(isGenerated).map(e => this.entityView(e)),
      running: this.running,
    });
  }

  private entityView(e: Entity): ConceptEntityView {
    // The options of each step: the results so far, then linked files (Files list) not used yet.
    const label = (o: StepOption) => o.linked ? `${o.linked.name || path.basename(o.linked.path)} (${o.linked.type})` : undefined;
    // Image paths in the document are relative to its folder; the webview needs a full webview address.
    const withUri = (o: StepOption): ImageChoice => ({
      value: o.value, chosen: o.chosen, linked: label(o),
      uri: this.panel.webview.asWebviewUri(vscode.Uri.file(fullPath(this.document!.uri.fsPath, o.value))).toString(),
    });
    return {
      id: e.id,
      name: e.name,
      description: e.description,
      visualType: e.visualType,
      prompts: stepOptions(e, 'prompts', this.promptTexts).map(o => ({ value: o.value, chosen: o.chosen, linked: label(o) })),
      prompt: promptOf(e) ?? '',
      conceptImages: stepOptions(e, 'conceptImages').map(withUri),
      crop: e.conceptArt?.crop,
      tPoses: stepOptions(e, 'tPoses').map(withUri),
      notReady: {
        prompts: notReadyReason(e, 'prompts') ?? null,
        conceptImages: notReadyReason(e, 'conceptImages') ?? null,
        tPoses: notReadyReason(e, 'tPoses') ?? null,
      },
    };
  }

  private async onMessage(message: ConceptFromWebview): Promise<void> {
    try {
      switch (message.type) {
        case 'ready':
          this.sendState();
          break;
        case 'chooseDocument': {
          const uri = await chooseDesignDocument({ ask: true });
          if (uri) { await this.setDocument(uri); }
          break;
        }
        case 'openGameDesign':
          if (this.document) { await openInGameDesign(this.document.uri); }
          break;
        case 'run':
          await this.run(message.step, message.entityIds, Math.min(Math.max(1, message.count), 8));
          break;
        case 'choose':
          // The index counts the options as the tab shows them, linked files included (stepOptions).
          await this.change(message.entityId, e => chooseOption(e, message.step, message.index, this.promptTexts, message.imageSize));
          break;
        case 'unchoose':
          await this.change(message.entityId, e => unchooseOption(e, message.step, message.index, this.promptTexts));
          break;
        case 'editDescription':
          await this.change(message.entityId, e => { e.description = message.value.trim(); });
          break;
        case 'setCrop':
          await this.change(message.entityId, e => setCrop(ensureState(e), message.crop));
          break;
        case 'editPrompt':
          await this.change(message.entityId, e => setPrompt(e, message.value));
          break;
      }
    } catch (error) {
      this.status('error', reportError(error, 'Concept art'));
    }
  }

  /** Changes one entity in the document and saves it. */
  private async change(entityId: string, fn: (entity: Entity) => void): Promise<DesignDocument> {
    if (!this.document) { throw new Error('No design document is open.'); }
    const document = this.document;
    // One change at a time: a click on a prompt also saves the text box the user was typing in, and
    // two changes at the same moment could overwrite each other.
    const change = this.lastChange.then(() => changeDesign(document, d => fn(findEntity(d, entityId)), { save: true }));
    this.lastChange = change.catch(() => undefined);   // errors are reported by whoever asked for the change
    return change;
  }

  /** Runs one generation step for the selected entities, in bulk. */
  private async run(step: ConceptStepId, entityIds: string[], count: number): Promise<void> {
    if (!this.document) { throw new Error('No design document is open.'); }
    // Pressing Run right after typing a description saves it and starts the run at the same moment.
    await this.lastChange;
    if (this.running) { this.status('info', 'A step is already running. Wait for it to finish or cancel it.'); return; }

    const read = readDesign(this.document);
    if ('error' in read) { throw read.error; }
    const selected = read.design.entities.filter(e => entityIds.includes(e.id));
    const ready = selected.filter(e => !notReadyReason(e, step));
    const skipped = selected.filter(e => notReadyReason(e, step));
    if (ready.length === 0) {
      this.status('info', selected.length === 0 ? 'Select one or more entities first.' : `None of the selected entities is ready for this step: ${skipped.map(e => `${e.name} (${notReadyReason(e, step)})`).join(', ')}.`);
      return;
    }

    const label = CONCEPT_STEPS.find(s => s.id === step)!.label;
    // One item per option to generate, so cancelling stops between two images, not after a whole entity.
    const items = ready.flatMap(e => Array.from({ length: count }, (_, n) => ({ id: e.id, name: e.name, n: n + 1 })));
    this.running = true;
    this.sendState();
    this.status('busy', `${label}: ${items.length} item(s) for ${ready.length} entit${ready.length === 1 ? 'y' : 'ies'}…`);
    log(`${label}: starting ${items.length} item(s) for ${ready.map(e => e.name).join(', ')}`);

    try {
      const work = await this.prepare(step);
      const result = await vscode.window.withProgress(
        { location: vscode.ProgressLocation.Notification, title: `Concept art: ${label}`, cancellable: true },
        (progress, token) => runBulk(items, item => work(item.id), {
          isCancelled: () => token.isCancellationRequested,
          onProgress: (finished, total, item) => {
            progress.report({ increment: 100 / total, message: `${finished} of ${total} done (last: ${item.name})` });
          },
        }));

      for (const failure of result.failed) {
        log(`${label} failed for ${failure.item.name}: ${errorMessage(failure.error)}`);
      }
      const parts = [`${label}: ${result.done.length} of ${items.length} done`];
      if (result.cancelled) { parts.push('cancelled; finished results were kept'); }
      if (skipped.length > 0) { parts.push(`skipped ${skipped.map(e => `${e.name} (${notReadyReason(e, step)})`).join(', ')}`); }
      if (result.failed.length > 0) {
        parts.push(`${result.failed.length} failed`);
        this.status('error', `${parts.join('; ')}. First error: ${reportError(result.failed[0].error, label)}`);
      } else {
        this.status('info', `${parts.join('; ')}.`);
      }
    } finally {
      this.running = false;
      this.sendState();
    }
  }

  /**
   * Gets ready for a step (frees the graphics card, checks the server) and returns the function
   * that produces one option for one entity.
   */
  private async prepare(step: ConceptStepId): Promise<(entityId: string) => Promise<void>> {
    const comfy = new ComfyClient(comfyuiHost());
    if (step === 'prompts') {
      await comfy.free();
      const setting = operationSettings().describe_entity;
      // Check once, quickly, before the bulk run, instead of failing on every entity.
      await checkProvider(setting, ollamaHost());
      const backend = createBackend(setting, ollamaHost());
      return id => this.generatePrompt(id, backend);
    }
    const unloaded = await unloadOllamaModels(ollamaHost());
    if (unloaded.length > 0) { log(`Unloaded ${unloaded.join(', ')} from Ollama to free the graphics card.`); }
    if (!await comfy.isAvailable()) {
      throw new ComfyError(`ComfyUI is not reachable at ${comfyuiHost()}. Start ComfyUI, or change the address in the Brikstep settings.`);
    }
    // Check the custom workflow, or that the built-in workflow's model is installed, before anything runs.
    const prepared = await prepareStep(comfy, step === 'conceptImages' ? 'generate_concept_art' : 'generate_tpose');
    if (prepared.custom) { log(`Using the custom workflow ${prepared.custom.path}.`); }
    return step === 'conceptImages' ? id => this.generateConceptImage(id, comfy, prepared) : id => this.generateTPose(id, comfy, prepared);
  }

  /** The current version of an entity, read from the document just before it is used. */
  private currentEntity(entityId: string): { design: DesignDocument; entity: Entity } {
    const read = readDesign(this.document!);
    if ('error' in read) { throw read.error; }
    return { design: read.design, entity: findEntity(read.design, entityId) };
  }

  private async generatePrompt(entityId: string, backend: Backend): Promise<void> {
    const { design, entity } = this.currentEntity(entityId);
    // cleanPrompt throws on an unusable reply, so a failed answer is never stored.
    const prompt = cleanPrompt(await backend.generate(buildPromptRequest(entity, design)));
    await this.change(entityId, e => addPrompt(e, prompt));
  }

  private async generateConceptImage(entityId: string, comfy: ComfyClient, step: PreparedStep): Promise<void> {
    const { entity } = this.currentEntity(entityId);
    const prompt = promptOf(entity);
    if (!prompt) { throw new Error(`${entity.name} has no prompt.`); }
    const seed = randomSeed();
    const result = await runStep(comfy, step, { prompt }, seed, () => buildFluxWorkflow(prompt, seed, 768, 1024, 'brikstep-concept', step.model));
    const path = await this.saveResult(comfy, result, entityId, `concept-${Date.now()}-${seed}`);
    await this.change(entityId, e => addChoice(ensureState(e).conceptImages, path));
  }

  private async generateTPose(entityId: string, comfy: ComfyClient, step: PreparedStep): Promise<void> {
    const { entity } = this.currentEntity(entityId);
    const concept = chosenValue(entity.conceptArt?.conceptImages);
    const crop = entity.conceptArt?.crop;
    if (!concept || !crop) { throw new Error(`${entity.name} needs a chosen, cropped concept image.`); }
    // ComfyUI cannot read files from the project, so the concept image is uploaded first.
    // A linked concept image may be outside the document's folder, so its path can be relative or full.
    const data = await vscode.workspace.fs.readFile(vscode.Uri.file(fullPath(this.document!.uri.fsPath, concept)));
    const uploaded = await comfy.uploadImage(Buffer.from(data), `brikstep-${entityId}-concept.png`);
    const seed = randomSeed();
    // A custom workflow also gets the chosen prompt, for workflows that use the description.
    const values = { image: uploaded, crop, prompt: promptOf(entity) };
    const result = await runStep(comfy, step, values, seed, () => buildTPoseWorkflow(uploaded, crop, seed, 'brikstep-tpose', step.model), TPOSE_TIMEOUT_MS);
    const path = await this.saveResult(comfy, result, entityId, `tpose-${Date.now()}-${seed}`);
    await this.change(entityId, e => addChoice(ensureState(e).tPoses, path));
  }

  /** Downloads ComfyUI's result, saves it in assets/<entity id>/ and returns that relative path. */
  private async saveResult(comfy: ComfyClient, result: ComfyFileRef, entityId: string, baseName: string): Promise<string> {
    const data = await comfy.download(result);
    // Keep the file type the workflow saved (a custom workflow may save JPEG or WebP).
    const extension = /\.[a-z0-9]+$/i.exec(result.filename)?.[0].toLowerCase() ?? '.png';
    const relative = `assets/${entityId}/${baseName}${extension}`;
    // workspace.fs.writeFile creates the missing folders as well.
    await vscode.workspace.fs.writeFile(vscode.Uri.joinPath(this.folder(), relative), data);
    return relative;
  }
}

function findEntity(design: DesignDocument, id: string): Entity {
  const entity = design.entities.find(e => e.id === id);
  if (!entity) { throw new Error(`The entity "${id}" no longer exists in the design document.`); }
  return entity;
}

/** A random seed for the image models; different seeds give different images for the same prompt. */
function randomSeed(): number {
  return Math.floor(Math.random() * 2147483647);
}
