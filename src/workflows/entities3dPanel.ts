/**
 * The 3D Entities workflow tab (README: "Concept-art-to-3D-model pipeline").
 *
 * The user ticks entities and makes several 3D models for all of them at once, with Trellis.2 in
 * ComfyUI (or the user's own workflow, see imageSteps.ts), from each entity's chosen T-pose. Then
 * they pick one model per entity to continue with, in the Texturing or 3D to cloth tab.
 *
 * Every finished model is saved as assets/<entity id>/model-<time>-<seed>.glb with a preview picture
 * next to it, and written into the design document at once, so a cancelled run keeps what it made.
 */

import * as vscode from 'vscode';
import * as path from 'path';
import { DesignDocument, Entity, isMeshType, meshParts } from '../model/designDocument';
import { depthFirst } from '../model/tree';
import type { Entities3dFromWebview, Entities3dToWebview, ModelEntityView } from '../shared/messages';
import { chooseDesignDocument, changeDesign, readDesign, openInGameDesign, rememberDocument } from '../gddFile';
import { webviewHtml } from './webviewHtml';
import { chosenValue } from '../pipeline/conceptArt';
import { addModel, checkFaces, chooseModel, modelNotReadyReason, modelOptions, previewPath, sourcePicture } from '../pipeline/entities3d';
import { fullPath } from '../linkedFiles';
import { runBulk } from '../pipeline/bulk';
import { unloadOllamaModels } from '../ai/operations';
import { ComfyClient, DEFAULT_MODEL_FACES, buildTrellisWorkflow } from '../ai/comfyui';
import { IMAGE_EXTENSIONS, pickResult } from '../ai/customWorkflow';
import { PreparedStep, prepareStep, runStepFiles } from './imageSteps';
import { ComfyError, errorMessage } from '../errors';
import { comfyuiHost, ollamaHost } from '../settings';
import { log, reportError } from '../report';

/** How long one model may take. It is about a minute on a fast graphics card, but much longer on a small one. */
const MODEL_TIMEOUT_MS = 60 * 60 * 1000;

export class Entities3dPanel {
  /** There is at most one 3D Entities tab; opening it again brings the existing one to the front. */
  private static current: Entities3dPanel | undefined;

  private document: vscode.TextDocument | undefined;
  private running = false;
  /** Whether entities without a T-pose use their concept image (a tick box in the tab). */
  private useConcept = false;
  /** Folders outside the document's folder that hold pictures the webview may show. */
  private extraRoots: string[] = [];
  private readonly disposables: vscode.Disposable[] = [];

  /** Opens the tab (or shows it if it is already open). */
  static async show(extensionUri: vscode.Uri): Promise<void> {
    if (Entities3dPanel.current) {
      Entities3dPanel.current.panel.reveal();
      return;
    }
    const panel = vscode.window.createWebviewPanel('brikstep.entities3d', '3D Entities', vscode.ViewColumn.Active,
      { enableScripts: true, retainContextWhenHidden: true });
    Entities3dPanel.current = new Entities3dPanel(panel, extensionUri);
    const uri = await chooseDesignDocument({ ask: false });
    if (uri) { await Entities3dPanel.current.setDocument(uri); } else { await Entities3dPanel.current.sendState(); }
  }

  private constructor(private readonly panel: vscode.WebviewPanel, private readonly extensionUri: vscode.Uri) {
    panel.iconPath = new vscode.ThemeIcon('symbol-namespace');
    this.setResourceRoots();
    panel.webview.html = webviewHtml(panel.webview, extensionUri, 'entities3d', '3D Entities');
    this.disposables.push(
      panel.webview.onDidReceiveMessage((m: Entities3dFromWebview) => this.onMessage(m)),
      // Any change to the document (for example a T-pose chosen in the Concept art tab) refreshes the view.
      vscode.workspace.onDidChangeTextDocument(e => { if (e.document === this.document) { void this.sendState(); } }),
    );
    panel.onDidDispose(() => {
      Entities3dPanel.current = undefined;
      this.disposables.forEach(d => d.dispose());
    });
  }

  /** The webview may only load files from these folders: the extension's own, and those with the pictures. */
  private setResourceRoots(): void {
    const roots = [vscode.Uri.joinPath(this.extensionUri, 'out'), vscode.Uri.joinPath(this.extensionUri, 'media')];
    if (this.document) { roots.push(vscode.Uri.joinPath(this.document.uri, '..')); }
    roots.push(...this.extraRoots.map(f => vscode.Uri.file(f)));
    this.panel.webview.options = { enableScripts: true, localResourceRoots: roots };
  }

  private async setDocument(uri: vscode.Uri): Promise<void> {
    this.document = await vscode.workspace.openTextDocument(uri);
    rememberDocument(uri);
    this.setResourceRoots();
    await this.sendState();
  }

  private post(message: Entities3dToWebview): void {
    void this.panel.webview.postMessage(message);
  }

  private status(kind: 'info' | 'error' | 'busy', message: string): void {
    this.post({ type: 'status', status: { kind, message } });
  }

  /** A location from the design document (relative to its folder, or full) as a file address. */
  private resolve(stored: string): vscode.Uri {
    return vscode.Uri.file(fullPath(this.document!.uri.fsPath, stored));
  }

  /** Sends the 3D entities, their source pictures and their models to the webview. */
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
    const { design } = read;
    const entities = design.entities.filter(e => isMeshType(e.visualType));

    // Pictures outside the document's folder (linked files) need their folder on the allowed list.
    const docFolder = path.dirname(this.document.uri.fsPath).toLowerCase() + path.sep;
    const pictures = entities.flatMap(e => [sourcePicture(e, this.useConcept)?.path, ...modelOptions(e).map(o => o.value)]);
    const folders = pictures.filter(p => p !== undefined).map(p => path.dirname(this.resolve(p).fsPath))
      .filter(f => !(f.toLowerCase() + path.sep).startsWith(docFolder));
    const extra = [...new Set(folders)].sort();
    if (extra.join('|') !== this.extraRoots.join('|')) {
      this.extraRoots = extra;
      this.setResourceRoots();
    }

    this.post({
      type: 'state',
      documentName: vscode.workspace.asRelativePath(this.document.uri),
      entities: await Promise.all(entities.map(e => this.entityView(design, e))),
      tree: depthFirst(design.entities).map(e => ({ id: e.id, name: e.name, parentId: e.parentId, type: e.visualType,
        text: [e.name, e.id, e.visualType ?? '', e.description].join('\n') })),
      useConcept: this.useConcept,
      running: this.running,
    });
  }

  private async entityView(design: DesignDocument, e: Entity): Promise<ModelEntityView> {
    const uri = (stored: string) => this.panel.webview.asWebviewUri(this.resolve(stored)).toString();
    const source = sourcePicture(e, this.useConcept);
    return {
      id: e.id,
      name: e.name,
      description: e.description,
      visualType: e.visualType,
      parts: meshParts(design, e).map(p => p.name),
      source: source ? { uri: uri(source.path), label: source.label } : undefined,
      models: await Promise.all(modelOptions(e).map(async o => ({
        path: o.value,
        chosen: o.chosen,
        previewUri: await exists(this.resolve(previewPath(o.value))) ? uri(previewPath(o.value)) : undefined,
        missing: !await exists(this.resolve(o.value)),
        linked: o.linked ? `${o.linked.name || path.basename(o.linked.path)} (${o.linked.type})` : undefined,
      }))),
      notReady: modelNotReadyReason(e, this.useConcept) ?? null,
    };
  }

  private async onMessage(message: Entities3dFromWebview): Promise<void> {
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
        case 'useConcept':
          this.useConcept = message.value;
          await this.sendState();
          break;
        case 'run':
          await this.run(message.entityIds, Math.min(Math.max(1, Math.round(message.count) || 1), 8), checkFaces(message.faces, DEFAULT_MODEL_FACES));
          break;
        case 'choose':
          await this.change(message.entityId, e => chooseModel(e, message.path));
          break;
        case 'openFile':
          // Opens the model in the computer's own 3D viewer (for example 3D Viewer on Windows).
          await vscode.env.openExternal(this.resolve(message.path));
          break;
        case 'revealFile':
          await vscode.commands.executeCommand('revealFileInOS', this.resolve(message.path));
          break;
      }
    } catch (error) {
      this.status('error', reportError(error, '3D Entities'));
    }
  }

  /** Changes one entity in the document and saves it. */
  private async change(entityId: string, fn: (entity: Entity) => void): Promise<void> {
    if (!this.document) { throw new Error('No design document is open.'); }
    await changeDesign(this.document, d => fn(findEntity(d, entityId)), { save: true });
  }

  /** Makes `count` models for each of the ticked entities that has a picture to start from. */
  private async run(entityIds: string[], count: number, faces: number): Promise<void> {
    if (!this.document) { throw new Error('No design document is open.'); }
    if (this.running) { this.status('info', 'Models are already being made. Wait for the run to finish or cancel it.'); return; }

    const read = readDesign(this.document);
    if ('error' in read) { throw read.error; }
    const useConcept = this.useConcept;
    const reason = (e: Entity) => modelNotReadyReason(e, useConcept);
    const selected = read.design.entities.filter(e => entityIds.includes(e.id));
    const ready = selected.filter(e => !reason(e));
    const skipped = selected.filter(e => reason(e)).map(e => `${e.name} (${reason(e)})`).join(', ');
    if (ready.length === 0) {
      this.status('info', selected.length === 0 ? 'Tick one or more entities first.' : `None of the ticked entities is ready: ${skipped}.`);
      return;
    }

    // One item per model, so cancelling stops between two models, not after a whole entity.
    const items = ready.flatMap(e => Array.from({ length: count }, () => ({ id: e.id, name: e.name })));
    this.running = true;
    try {
      await this.sendState();
      this.status('busy', `Making ${items.length} 3D model(s) for ${ready.map(e => e.name).join(', ')}…`);
      log(`3D Entities: starting ${items.length} model(s) for ${ready.map(e => e.name).join(', ')}, about ${faces} faces each.`);

      const comfy = new ComfyClient(comfyuiHost());
      const unloaded = await unloadOllamaModels(ollamaHost());
      if (unloaded.length > 0) { log(`Unloaded ${unloaded.join(', ')} from Ollama to free the graphics card.`); }
      if (!await comfy.isAvailable()) {
        throw new ComfyError(`ComfyUI is not reachable at ${comfyuiHost()}. Start ComfyUI, or change the address in the Brikstep settings.`);
      }
      const step = await prepareStep(comfy, 'generate_model');
      if (step.custom) { log(`Using the custom workflow ${step.custom.path}.`); }

      const result = await vscode.window.withProgress(
        { location: vscode.ProgressLocation.Notification, title: '3D Entities', cancellable: true },
        (progress, token) => runBulk(items, item => this.generate(item.id, comfy, step, faces, useConcept), {
          isCancelled: () => token.isCancellationRequested,
          onProgress: (finished, total, item) =>
            progress.report({ increment: 100 / total, message: `${finished} of ${total} done (last: ${item.name})` }),
        }));

      for (const failure of result.failed) { log(`3D model failed for ${failure.item.name}: ${errorMessage(failure.error)}`); }
      const parts = [`${result.done.length} of ${items.length} 3D model(s) made`];
      if (result.cancelled) { parts.push('cancelled; finished models were kept'); }
      if (skipped) { parts.push(`skipped ${skipped}`); }
      if (result.failed.length > 0) {
        parts.push(`${result.failed.length} failed`);
        this.status('error', `${parts.join('; ')}. First error: ${reportError(result.failed[0].error, '3D Entities')}`);
      } else {
        this.status('info', `${parts.join('; ')}.`);
      }
    } finally {
      this.running = false;
      await this.sendState();
    }
  }

  /** Makes one model for one entity, saves it with its preview, and adds it to the design document. */
  private async generate(entityId: string, comfy: ComfyClient, step: PreparedStep, faces: number, useConcept: boolean): Promise<void> {
    // Read the entity just before it is used: the user may have chosen another T-pose during the run.
    const read = readDesign(this.document!);
    if ('error' in read) { throw read.error; }
    const entity = findEntity(read.design, entityId);
    const source = sourcePicture(entity, useConcept);
    if (!source) { throw new Error(`${entity.name} has no picture to make a 3D model from.`); }

    // ComfyUI cannot read files from the project, so the picture is uploaded first.
    const extension = path.extname(source.path) || '.png';
    const picture = Buffer.from(await vscode.workspace.fs.readFile(this.resolve(source.path)));
    const image = await comfy.uploadFile(picture, `brikstep-${entityId}-model-source${extension}`);
    const seed = Math.floor(Math.random() * 2147483647);
    // A custom workflow gets the whole picture: it cannot be told when there is no crop.
    const values = { image, prompt: chosenValue(entity.conceptArt?.prompts) ?? entity.description };
    const started = Date.now();
    const { result, files } = await runStepFiles(comfy, step, values, seed,
      () => buildTrellisWorkflow(image, seed, faces, 'brikstep-model', step.model, source.crop), MODEL_TIMEOUT_MS);

    const stored = `assets/${entityId}/model-${Date.now()}-${seed}${path.extname(result.filename).toLowerCase() || '.glb'}`;
    // workspace.fs.writeFile creates the missing folders as well.
    await vscode.workspace.fs.writeFile(this.resolve(stored), await comfy.download(result));
    // The preview is a picture the workflow saved as well (Save Image); a custom workflow may not have one.
    const preview = pickResult(files.filter(f => f.type === 'output'), IMAGE_EXTENSIONS);
    if (preview) {
      try {
        await vscode.workspace.fs.writeFile(this.resolve(previewPath(stored)), await comfy.download(preview));
      } catch (error) {
        log(`The preview of ${stored} could not be saved: ${errorMessage(error)}`);
      }
    }
    log(`3D Entities: saved ${stored} after ${Math.round((Date.now() - started) / 1000)} s.`);
    await this.change(entityId, e => addModel(e, stored));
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
