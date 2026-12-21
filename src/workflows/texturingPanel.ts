/**
 * The Texturing tab: gives a 3D model new textures from a reference image, using the user's own
 * ComfyUI workflow (Brikstep has no built-in texturing workflow; see imageSteps.ts).
 *
 * The user picks an entity of the design document (or none), a 3D model and a reference picture
 * (by default the entity's chosen T-pose or concept image), and how many options to make. Brikstep
 * uploads both files to ComfyUI, runs the workflow once per option with a new seed, and saves every
 * textured model in assets/<entity id>/ (or assets/textured/ without an entity) next to the document.
 * The results are listed in the tab, where a result can also be textured again.
 */

import * as vscode from 'vscode';
import { DesignDocument, Entity, isGenerated } from '../model/designDocument';
import type { TexturingFromWebview, TexturingToWebview, TexturingFile } from '../shared/messages';
import { chooseDesignDocument, readDesign, rememberDocument } from '../gddFile';
import { webviewHtml } from './webviewHtml';
import { chosenValue, linkedFilesOf } from '../pipeline/conceptArt';
import { ComfyClient } from '../ai/comfyui';
import { IMAGE_EXTENSIONS, MESH_EXTENSIONS } from '../ai/customWorkflow';
import { unloadOllamaModels } from '../ai/operations';
import { ComfyError, errorMessage } from '../errors';
import { comfyuiHost, imageOperationSettings, ollamaHost } from '../settings';
import { workflowProblem, projectFolder } from '../workflowFiles';
import { chooseImageWorkflow, prepareStep, runStep } from './imageSteps';
import { log, reportError } from '../report';

/** Linked file types (the entity's Files list) offered as reference pictures, best first. */
const LINKED_PICTURES = ['T-Pose', 'Cropped Concept', 'Concept'];
/** Linked file types offered as models to texture, in the order one is picked by default. */
const LINKED_MODELS = ['Cloth Mesh', 'Low-Poly Model', 'High-Poly Model', 'Very High-Poly Model'];

/** How long one texturing run may take; texturing renders and paints many views, so it can be slow. */
const TEXTURE_TIMEOUT_MS = 60 * 60 * 1000;

export class TexturingPanel {
  private static current: TexturingPanel | undefined;

  private document: vscode.TextDocument | undefined;
  private entityId = '';
  /** True once the user picked an entity (or none) themselves; until then the first entity is used. */
  private entityPicked = false;
  private mesh = '';
  private image = '';
  private running = false;
  private readonly disposables: vscode.Disposable[] = [];

  static async show(extensionUri: vscode.Uri): Promise<void> {
    if (TexturingPanel.current) {
      TexturingPanel.current.panel.reveal();
      return;
    }
    const panel = vscode.window.createWebviewPanel('brikstep.texturing', 'Texturing', vscode.ViewColumn.Active,
      { enableScripts: true, retainContextWhenHidden: true });
    TexturingPanel.current = new TexturingPanel(panel, extensionUri);
    const uri = await chooseDesignDocument({ ask: false });
    if (uri) { await TexturingPanel.current.setDocument(uri); } else { await TexturingPanel.current.sendState(); }
  }

  private constructor(private readonly panel: vscode.WebviewPanel, private readonly extensionUri: vscode.Uri) {
    panel.iconPath = new vscode.ThemeIcon('symbol-color');
    this.setResourceRoots();
    panel.webview.html = webviewHtml(panel.webview, extensionUri, 'texturing', 'Texturing');
    this.disposables.push(
      panel.webview.onDidReceiveMessage((m: TexturingFromWebview) => this.onMessage(m)),
      vscode.workspace.onDidChangeTextDocument(e => { if (e.document === this.document) { void this.sendState(); } }),
      // The chosen workflow lives in the settings; show changes made in the AI models tab.
      vscode.workspace.onDidChangeConfiguration(e => { if (e.affectsConfiguration('brikstep.imageOperations')) { void this.sendState(); } }),
    );
    panel.onDidDispose(() => {
      TexturingPanel.current = undefined;
      this.disposables.forEach(d => d.dispose());
    });
  }

  /** The folder files are stored relative to: the design document's folder, or else the project folder. */
  private folder(): vscode.Uri | undefined {
    return this.document ? vscode.Uri.joinPath(this.document.uri, '..') : projectFolder();
  }

  /** A stored path (relative to folder(), or full) as a file address. */
  private resolve(path: string): vscode.Uri {
    const folder = this.folder();
    return /^([a-zA-Z]:[\\/]|[\\/])/.test(path) || !folder ? vscode.Uri.file(path) : vscode.Uri.joinPath(folder, path);
  }

  /** The path to keep for a file: relative to folder() when inside it, with forward slashes. */
  private storePath(uri: vscode.Uri): string {
    const folder = this.folder();
    const base = folder ? folder.fsPath.replace(/[\\/]+$/, '') : '';
    if (folder && uri.fsPath.toLowerCase().startsWith(base.toLowerCase() + (process.platform === 'win32' ? '\\' : '/'))) {
      return uri.fsPath.slice(base.length + 1).replace(/\\/g, '/');
    }
    return uri.fsPath;
  }

  /** Where results go: assets/<entity id> or assets/textured, relative to folder(). */
  private outputFolder(): string {
    return `assets/${this.entityId || 'textured'}`;
  }

  /** The webview may show pictures from the document's folder and from the folder of the chosen picture. */
  private setResourceRoots(): void {
    const roots = [vscode.Uri.joinPath(this.extensionUri, 'out'), vscode.Uri.joinPath(this.extensionUri, 'media')];
    const folder = this.folder();
    if (folder) { roots.push(folder); }
    if (this.image) { roots.push(vscode.Uri.joinPath(this.resolve(this.image), '..')); }
    this.panel.webview.options = { enableScripts: true, localResourceRoots: roots };
  }

  private async setDocument(uri: vscode.Uri): Promise<void> {
    this.document = await vscode.workspace.openTextDocument(uri);
    rememberDocument(uri);
    this.entityId = '';
    this.entityPicked = false;
    this.mesh = '';
    this.image = '';
    await this.sendState();
  }

  private post(message: TexturingToWebview): void {
    void this.panel.webview.postMessage(message);
  }

  private status(kind: 'info' | 'error' | 'busy', message: string): void {
    this.post({ type: 'status', status: { kind, message } });
  }

  private design(): DesignDocument | undefined {
    if (!this.document) { return undefined; }
    const read = readDesign(this.document);
    return 'error' in read ? undefined : read.design;
  }

  private entity(design: DesignDocument | undefined): Entity | undefined {
    return design?.entities.find(e => e.id === this.entityId);
  }

  /** The files in one folder (relative to folder()) whose names end in one of the extensions; newest first. */
  private async filesIn(relativeFolder: string, extensions: string[], startsWith = ''): Promise<string[]> {
    const folder = this.folder();
    if (!folder) { return []; }
    try {
      const entries = await vscode.workspace.fs.readDirectory(vscode.Uri.joinPath(folder, relativeFolder));
      return entries
        .filter(([name, type]) => type === vscode.FileType.File && name.startsWith(startsWith) && extensions.some(ext => name.toLowerCase().endsWith(ext)))
        .map(([name]) => `${relativeFolder}/${name}`)
        .sort()
        .reverse();
    } catch {
      return [];   // the folder does not exist yet
    }
  }

  private async sendState(): Promise<void> {
    const design = this.design();
    if (design && !this.entityPicked && !this.entityId && design.entities.length > 0) { this.entityId = design.entities[0].id; }
    const entity = this.entity(design);

    // Reference pictures: the entity's T-poses and concept images, the chosen ones first.
    const art = entity?.conceptArt;
    const pictures: TexturingFile[] = [];
    for (const [list, kind] of [[art?.tPoses ?? [], 'T-pose'], [art?.conceptImages ?? [], 'Concept image']] as const) {
      [...list].sort((a, b) => Number(b.chosen) - Number(a.chosen)).forEach((c, i) =>
        pictures.push({ path: c.value, label: `${kind} ${i + 1}${c.chosen ? ' (chosen)' : ''}` }));
    }
    // Then the pictures linked in the entity's Files list.
    const linkedPictures = LINKED_PICTURES.flatMap(type => entity ? linkedFilesOf(entity, [type]) : []);
    for (const file of linkedPictures) {
      if (!pictures.some(p => p.path === file.path)) { pictures.push({ path: file.path, label: `${file.name || file.path} (linked ${file.type})` }); }
    }
    if (!this.image) {
      this.image = chosenValue(art?.tPoses) ?? chosenValue(art?.conceptImages) ?? linkedPictures[0]?.path ?? '';
    }
    if (this.image && !pictures.some(p => p.path === this.image)) { pictures.unshift({ path: this.image, label: this.image }); }

    // 3D models: the files in the entity's assets folder, then whatever was chosen elsewhere.
    const meshes: TexturingFile[] = (await this.filesIn(this.outputFolder(), MESH_EXTENSIONS)).map(path => ({ path, label: path }));
    // The models linked in the entity's Files list come first: the user linked them on purpose.
    const linkedModels = LINKED_MODELS.flatMap(type => entity ? linkedFilesOf(entity, [type]) : []);
    for (const file of [...linkedModels].reverse()) {
      const at = meshes.findIndex(m => m.path === file.path);
      if (at >= 0) { meshes.splice(at, 1); }
      meshes.unshift({ path: file.path, label: `${file.name || file.path} (linked ${file.type})` });
    }
    // Before all of them comes the model chosen in the 3D Entities tab.
    const chosenModel = chosenValue(entity?.models);
    if (chosenModel) {
      const at = meshes.findIndex(m => m.path === chosenModel);
      if (at >= 0) { meshes.splice(at, 1); }
      meshes.unshift({ path: chosenModel, label: `${chosenModel} (chosen 3D model)` });
    }
    if (!this.mesh && meshes.length > 0) { this.mesh = meshes.find(m => !m.path.includes('/textured-'))?.path ?? meshes[0].path; }
    if (this.mesh && !meshes.some(m => m.path === this.mesh)) { meshes.unshift({ path: this.mesh, label: this.mesh }); }

    const results = (await this.filesIn(this.outputFolder(), MESH_EXTENSIONS, 'textured-')).map(path => ({ path, label: path.split('/').pop()! }));
    const workflowPath = imageOperationSettings().texture_model.workflow;
    this.setResourceRoots();
    this.post({
      type: 'state',
      documentName: this.document ? vscode.workspace.asRelativePath(this.document.uri) : null,
      entities: (design?.entities ?? []).filter(isGenerated).map(e => ({ id: e.id, name: e.name })),
      entityId: this.entityId,
      meshes,
      images: pictures,
      mesh: this.mesh,
      image: this.image,
      imageUri: this.image ? this.panel.webview.asWebviewUri(this.resolve(this.image)).toString() : undefined,
      results,
      workflow: { path: workflowPath, problem: workflowPath ? await workflowProblem('texture_model', workflowPath) : undefined },
      running: this.running,
    });
  }

  private async onMessage(message: TexturingFromWebview): Promise<void> {
    try {
      switch (message.type) {
        case 'ready':
          break;
        case 'chooseDocument': {
          const uri = await chooseDesignDocument({ ask: true });
          if (uri) { await this.setDocument(uri); }
          return;
        }
        case 'chooseWorkflow':
          await chooseImageWorkflow('texture_model');
          break;
        case 'selectEntity':
          this.entityId = message.entityId;
          this.entityPicked = true;
          this.mesh = '';
          this.image = '';
          break;
        case 'selectMesh':
          this.mesh = message.path;
          break;
        case 'selectImage':
          this.image = message.path;
          break;
        case 'chooseMeshFile': {
          const picked = await vscode.window.showOpenDialog({ canSelectMany: false, defaultUri: this.folder(), openLabel: 'Texture this model',
            filters: { '3D models': MESH_EXTENSIONS.map(e => e.slice(1)) }, title: 'Choose the 3D model to texture' });
          if (picked) { this.mesh = this.storePath(picked[0]); }
          break;
        }
        case 'chooseImageFile': {
          const picked = await vscode.window.showOpenDialog({ canSelectMany: false, defaultUri: this.folder(), openLabel: 'Use this picture',
            filters: { Pictures: IMAGE_EXTENSIONS.map(e => e.slice(1)) }, title: 'Choose the reference picture for the textures' });
          if (picked) { this.image = this.storePath(picked[0]); }
          break;
        }
        case 'run':
          await this.run(Math.min(Math.max(1, message.count), 4));
          break;
        case 'openFile':
          // Opens the model in the computer's own 3D viewer (for example 3D Viewer on Windows).
          await vscode.env.openExternal(this.resolve(message.path));
          return;
        case 'revealFile':
          await vscode.commands.executeCommand('revealFileInOS', this.resolve(message.path));
          return;
      }
      await this.sendState();
    } catch (error) {
      this.status('error', reportError(error, 'Texturing'));
      await this.sendState();
    }
  }

  /** Makes `count` textured versions of the chosen model, one ComfyUI run each. */
  private async run(count: number): Promise<void> {
    if (this.running) { this.status('info', 'Texturing is already running. Wait for it to finish or cancel it.'); return; }
    if (!this.mesh) { throw new Error('Choose the 3D model to texture first.'); }
    if (!this.image) { throw new Error('Choose a reference picture first.'); }
    if (!this.folder()) { throw new Error('Open a folder or a design document first, so Brikstep knows where to save the results.'); }

    const comfy = new ComfyClient(comfyuiHost());
    const unloaded = await unloadOllamaModels(ollamaHost());
    if (unloaded.length > 0) { log(`Unloaded ${unloaded.join(', ')} from Ollama to free the graphics card.`); }
    if (!await comfy.isAvailable()) {
      throw new ComfyError(`ComfyUI is not reachable at ${comfyuiHost()}. Start ComfyUI, or change the address in the Brikstep settings.`);
    }
    const step = await prepareStep(comfy, 'texture_model');
    const entity = this.entity(this.design());
    const prompt = chosenValue(entity?.conceptArt?.prompts) ?? entity?.description ?? '';

    this.running = true;
    await this.sendState();
    this.status('busy', `Texturing ${this.mesh}: uploading the model and the picture to ComfyUI…`);
    let done = 0;
    const failures: string[] = [];
    try {
      // ComfyUI cannot read files from the project, so both files are uploaded once for all runs.
      const meshExtension = extensionOf(this.mesh, '.glb');
      const mesh = await comfy.uploadFile(Buffer.from(await vscode.workspace.fs.readFile(this.resolve(this.mesh))),
        `brikstep-texture-model${meshExtension}`, '3d', meshExtension === '.glb' ? 'model/gltf-binary' : 'application/octet-stream');
      const image = await comfy.uploadFile(Buffer.from(await vscode.workspace.fs.readFile(this.resolve(this.image))),
        `brikstep-texture-reference${extensionOf(this.image, '.png')}`);
      log(`Texturing: ${this.mesh} with ${this.image}, ${count} option(s), workflow ${step.custom?.path}.`);

      const cancelled = await vscode.window.withProgress(
        { location: vscode.ProgressLocation.Notification, title: 'Texturing', cancellable: true },
        async (progress, token) => {
          for (let n = 1; n <= count; n++) {
            if (token.isCancellationRequested) { return true; }
            const started = Date.now();
            progress.report({ message: `option ${n} of ${count}…` });
            this.status('busy', `Texturing ${this.mesh}: option ${n} of ${count} is running in ComfyUI…`);
            try {
              const seed = Math.floor(Math.random() * 2147483647);
              const result = await runStep(comfy, step, { mesh, image, prompt }, seed, undefined, TEXTURE_TIMEOUT_MS);
              const relative = `${this.outputFolder()}/textured-${Date.now()}-${seed}${extensionOf(result.filename, '.glb')}`;
              await vscode.workspace.fs.writeFile(this.resolve(relative), await comfy.download(result));
              log(`Texturing: saved ${relative} after ${Math.round((Date.now() - started) / 1000)} s.`);
              done++;
              await this.sendState();
            } catch (error) {
              failures.push(errorMessage(error));
              log(`Texturing option ${n} failed: ${errorMessage(error)}`);
            }
            progress.report({ increment: 100 / count });
          }
          return false;
        });

      const parts = [`Texturing: ${done} of ${count} done`];
      if (cancelled) { parts.push('cancelled; finished results were kept'); }
      if (failures.length > 0) {
        this.status('error', `${parts.join('; ')}; ${failures.length} failed. First error: ${failures[0]}`);
      } else {
        this.status('info', `${parts.join('; ')}. The results are listed below.`);
      }
    } finally {
      this.running = false;
      await this.sendState();
    }
  }
}

/** The file extension of a path, such as ".glb", or the fallback when it has none. */
function extensionOf(path: string, fallback: string): string {
  return /\.[a-z0-9]+$/i.exec(path)?.[0].toLowerCase() ?? fallback;
}
