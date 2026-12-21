/**
 * The 3D to cloth tab: turns a generated 3D model of a piece of cloth into a single-layer mesh
 * that game engines can simulate as cloth, by running Brikstep's Blender script
 * (media/blender/cloth.py) with the user's own Blender, without its window.
 *
 * The user picks an entity (Cloth entities come first), the model to convert (by default the
 * entity's chosen or linked model), optionally the body it hangs on (a model of the entity it is a part
 * of), which faces to keep, what to pin, and how many faces the result gets. Results are saved as
 * assets/<entity id>/cloth-<time>.glb (with a .blend next to it) and listed in the tab, where one
 * can be linked in the entity's Files list as its "Cloth Mesh".
 */

import * as vscode from 'vscode';
import { execFile } from 'child_process';
import { DesignDocument, Entity, assemblyOf, isMeshType } from '../model/designDocument';
import type { ClothFromWebview, ClothToWebview, ClothFile } from '../shared/messages';
import { changeDesign, chooseDesignDocument, readDesign, rememberDocument } from '../gddFile';
import { webviewHtml } from './webviewHtml';
import { chosenValue, linkedFilesOf } from '../pipeline/conceptArt';
import { MESH_EXTENSIONS } from '../ai/customWorkflow';
import { errorMessage } from '../errors';
import { blenderPath, saveBlenderPath } from '../settings';
import { projectFolder } from '../workflowFiles';
import { log, reportError } from '../report';
import {
  ClothResult, DEFAULT_CLOTH_FACES, KEEP_CHOICES, KeepChoice, PIN_CHOICES, PinChoice,
  blenderCandidates, clothArguments, readClothOutput,
} from '../pipeline/cloth';

/** Linked file types offered as the model to convert, in the order one is picked by default. */
const LINKED_MODELS = ['Low-Poly Model', 'High-Poly Model', 'Very High-Poly Model'];
/** The file type a result is linked as. */
const CLOTH_TYPE = 'Cloth Mesh';
/** Blender's remeshing of a large model can take a while, but not this long. */
const BLENDER_TIMEOUT_MS = 20 * 60 * 1000;

export class ClothPanel {
  private static current: ClothPanel | undefined;

  private document: vscode.TextDocument | undefined;
  private entityId = '';
  /** True once the user picked an entity (or none) themselves; until then the first Cloth entity is used. */
  private entityPicked = false;
  private mesh = '';
  /** The body model, '' for none; undefined until the default (the first body model) is applied. */
  private body: string | undefined;
  private keep: KeepChoice = 'outside';
  /** The pin choice; undefined until the user picks one (then "body" when there is a body, else "top"). */
  private pin: PinChoice | undefined;
  private faces = DEFAULT_CLOTH_FACES;
  private running = false;
  private readonly disposables: vscode.Disposable[] = [];

  static async show(extensionUri: vscode.Uri): Promise<void> {
    if (ClothPanel.current) {
      ClothPanel.current.panel.reveal();
      return;
    }
    const panel = vscode.window.createWebviewPanel('brikstep.cloth', '3D to cloth', vscode.ViewColumn.Active,
      { enableScripts: true, retainContextWhenHidden: true });
    ClothPanel.current = new ClothPanel(panel, extensionUri);
    const uri = await chooseDesignDocument({ ask: false });
    if (uri) { await ClothPanel.current.setDocument(uri); } else { await ClothPanel.current.sendState(); }
  }

  private constructor(private readonly panel: vscode.WebviewPanel, private readonly extensionUri: vscode.Uri) {
    panel.iconPath = new vscode.ThemeIcon('layers');
    panel.webview.options = { enableScripts: true, localResourceRoots: [vscode.Uri.joinPath(extensionUri, 'out'), vscode.Uri.joinPath(extensionUri, 'media')] };
    panel.webview.html = webviewHtml(panel.webview, extensionUri, 'cloth', '3D to cloth');
    this.disposables.push(
      panel.webview.onDidReceiveMessage((m: ClothFromWebview) => this.onMessage(m)),
      vscode.workspace.onDidChangeTextDocument(e => { if (e.document === this.document) { void this.sendState(); } }),
      vscode.workspace.onDidChangeConfiguration(e => { if (e.affectsConfiguration('brikstep.blenderPath')) { void this.sendState(); } }),
    );
    panel.onDidDispose(() => {
      ClothPanel.current = undefined;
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

  /** Where results go: assets/<entity id> or assets/cloth, relative to folder(). */
  private outputFolder(): string {
    return `assets/${this.entityId || 'cloth'}`;
  }

  private async setDocument(uri: vscode.Uri): Promise<void> {
    this.document = await vscode.workspace.openTextDocument(uri);
    rememberDocument(uri);
    this.entityId = '';
    this.entityPicked = false;
    this.resetChoices();
    await this.sendState();
  }

  /** Forgets the model and body choices, for example when another entity is picked. */
  private resetChoices(): void {
    this.mesh = '';
    this.body = undefined;
    this.pin = undefined;
  }

  private post(message: ClothToWebview): void {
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
  private async filesIn(relativeFolder: string, extensions: string[]): Promise<string[]> {
    const folder = this.folder();
    if (!folder) { return []; }
    try {
      const entries = await vscode.workspace.fs.readDirectory(vscode.Uri.joinPath(folder, relativeFolder));
      return entries
        .filter(([name, type]) => type === vscode.FileType.File && extensions.some(ext => name.toLowerCase().endsWith(ext)))
        .map(([name]) => `${relativeFolder}/${name}`)
        .sort()
        .reverse();
    } catch {
      return [];   // the folder does not exist yet
    }
  }

  /**
   * The models of an entity: the one chosen in the 3D Entities tab first, then those linked in its
   * Files list, then the others in its assets folder.
   */
  private async modelsOf(entity: Entity | undefined, folder: string, skipResults: boolean): Promise<ClothFile[]> {
    const chosen = chosenValue(entity?.models);
    const files: ClothFile[] = chosen ? [{ path: chosen, label: `${chosen} (chosen 3D model)` }] : [];
    for (const f of entity ? LINKED_MODELS.flatMap(type => linkedFilesOf(entity, [type])) : []) {
      if (!files.some(x => x.path === f.path)) { files.push({ path: f.path, label: `${f.name || f.path} (linked ${f.type})` }); }
    }
    for (const path of await this.filesIn(folder, MESH_EXTENSIONS)) {
      if (skipResults && path.split('/').pop()!.startsWith('cloth-')) { continue; }
      if (!files.some(f => f.path === path)) { files.push({ path, label: path }); }
    }
    return files;
  }

  private async sendState(): Promise<void> {
    const design = this.design();
    // Cloth entities first, then the other 3D types, each in tree order.
    const entities = (design?.entities ?? []).filter(e => isMeshType(e.visualType))
      .sort((a, b) => Number(b.visualType === 'Cloth') - Number(a.visualType === 'Cloth'));
    if (design && !this.entityPicked && !this.entityId && entities.length > 0) { this.entityId = entities[0].id; }
    const entity = this.entity(design);

    const meshes = await this.modelsOf(entity, this.outputFolder(), true);
    if (!this.mesh && meshes.length > 0) { this.mesh = meshes[0].path; }
    if (this.mesh && !meshes.some(m => m.path === this.mesh)) { meshes.unshift({ path: this.mesh, label: this.mesh }); }

    // The body: the models of the entity this cloth is a part of (see meshParts), or of its parent.
    const holder = design && entity ? assemblyOf(design, entity) ?? design.entities.find(e => e.id === entity.parentId) : undefined;
    const bodies = holder ? await this.modelsOf(holder, `assets/${holder.id}`, false) : [];
    if (this.body === undefined) { this.body = bodies[0]?.path ?? ''; }
    if (this.body && !bodies.some(b => b.path === this.body)) { bodies.unshift({ path: this.body, label: this.body }); }
    const pin = this.pin ?? (this.body ? 'body' : 'top');

    const linked = new Set((entity?.files ?? []).map(f => f.path));
    const results = (await this.filesIn(this.outputFolder(), ['.glb']))
      .filter(path => path.split('/').pop()!.startsWith('cloth-'))
      .map(path => ({ path, label: path.split('/').pop()!, linked: linked.has(path) }));

    const blender = await findBlender();
    this.post({
      type: 'state',
      documentName: this.document ? vscode.workspace.asRelativePath(this.document.uri) : null,
      entities: entities.map(e => ({ id: e.id, name: e.name, visualType: e.visualType })),
      entityId: this.entityId,
      meshes,
      mesh: this.mesh,
      bodies,
      body: this.body,
      keep: this.keep,
      pin,
      faces: this.faces,
      results,
      blender: 'path' in blender ? { path: blender.path } : { problem: blender.problem },
      running: this.running,
    });
  }

  private async onMessage(message: ClothFromWebview): Promise<void> {
    try {
      switch (message.type) {
        case 'ready':
          break;
        case 'chooseDocument': {
          const uri = await chooseDesignDocument({ ask: true });
          if (uri) { await this.setDocument(uri); }
          return;
        }
        case 'chooseBlender': {
          const picked = await vscode.window.showOpenDialog({ canSelectMany: false, openLabel: 'Use this Blender',
            title: 'Choose the Blender program (blender.exe on Windows)',
            filters: process.platform === 'win32' ? { Programs: ['exe'] } : undefined });
          if (picked) { await saveBlenderPath(picked[0].fsPath); }
          break;
        }
        case 'selectEntity':
          this.entityId = message.entityId;
          this.entityPicked = true;
          this.resetChoices();
          break;
        case 'selectMesh':
          this.mesh = message.path;
          break;
        case 'chooseMeshFile': {
          const picked = await this.chooseModel('Convert this model', 'Choose the 3D model of the cloth');
          if (picked) { this.mesh = picked; }
          break;
        }
        case 'selectBody':
          this.body = message.path;
          break;
        case 'chooseBodyFile': {
          const picked = await this.chooseModel('Use this body', 'Choose the model of the body the cloth hangs on');
          if (picked) { this.body = picked; }
          break;
        }
        case 'setOptions':
          if (KEEP_CHOICES.some(c => c.value === message.keep)) { this.keep = message.keep as KeepChoice; }
          if (PIN_CHOICES.some(c => c.value === message.pin)) { this.pin = message.pin as PinChoice; }
          if (Number.isFinite(message.faces)) { this.faces = Math.min(Math.max(100, Math.round(message.faces)), 50000); }
          break;
        case 'run':
          await this.run();
          break;
        case 'link':
          await this.link(message.path);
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
      this.status('error', reportError(error, '3D to cloth'));
      await this.sendState();
    }
  }

  private async chooseModel(openLabel: string, title: string): Promise<string | undefined> {
    const picked = await vscode.window.showOpenDialog({ canSelectMany: false, defaultUri: this.folder(), openLabel, title,
      filters: { '3D models': MESH_EXTENSIONS.map(e => e.slice(1)) } });
    return picked ? this.storePath(picked[0]) : undefined;
  }

  /** Runs the Blender script once on the chosen model. */
  private async run(): Promise<void> {
    if (this.running) { this.status('info', 'Blender is already making a cloth mesh. Wait for it to finish or cancel it.'); return; }
    if (!this.mesh) { throw new Error('Choose the 3D model of the cloth first.'); }
    if (!this.folder()) { throw new Error('Open a folder or a design document first, so Brikstep knows where to save the result.'); }
    const pin = this.pin ?? (this.body ? 'body' : 'top');
    if (pin === 'body' && !this.body) { throw new Error('Pinning where it touches the body needs a body model. Choose one, or pin the top edge.'); }
    const blender = await findBlender();
    if ('problem' in blender) { throw new Error(blender.problem); }

    const output = `${this.outputFolder()}/cloth-${Date.now()}.glb`;
    await vscode.workspace.fs.createDirectory(this.resolve(this.outputFolder()));
    const script = vscode.Uri.joinPath(this.extensionUri, 'media', 'blender', 'cloth.py').fsPath;
    const args = clothArguments(script, this.resolve(this.mesh).fsPath, this.resolve(output).fsPath, this.faces, this.keep,
      pin, this.body ? this.resolve(this.body).fsPath : undefined);
    log(`3D to cloth: ${blender.path} ${args.map(a => (/\s/.test(a) ? `"${a}"` : a)).join(' ')}`);

    this.running = true;
    await this.sendState();
    this.status('busy', `Blender is making a single-layer cloth mesh from ${this.mesh}…`);
    const started = Date.now();
    try {
      const result = await vscode.window.withProgress(
        { location: vscode.ProgressLocation.Notification, title: '3D to cloth: Blender is remeshing', cancellable: true },
        (_progress, token) => runBlender(blender.path, args, token));
      if (result === 'cancelled') {
        this.status('info', 'Cancelled; Blender was stopped.');
        return;
      }
      log(`3D to cloth: saved ${output} after ${Math.round((Date.now() - started) / 1000)} s: ${JSON.stringify(result)}.`);
      this.status('info', `Made ${output.split('/').pop()}: ${result.faces} faces, ${result.vertices} vertices, ${result.pinned} pinned. Open it to check it, then link it to the entity.`);
    } finally {
      this.running = false;
      await this.sendState();
    }
  }

  /** Adds a result to the entity's Files list as its Cloth Mesh. */
  private async link(path: string): Promise<void> {
    if (!this.document) { throw new Error('Open a design document first.'); }
    if (!this.entityId) { throw new Error('Choose the entity to link the cloth mesh to first.'); }
    await changeDesign(this.document, design => {
      const entity = design.entities.find(e => e.id === this.entityId);
      if (!entity) { throw new Error(`Entity ${this.entityId} not found.`); }
      entity.files = [...(entity.files ?? []).filter(f => f.path !== path), { name: 'Cloth mesh', type: CLOTH_TYPE, path }];
    }, { save: true });
    this.status('info', `Linked ${path} as the Cloth Mesh of the entity, in its Files list.`);
  }
}

/** The Blender program to use: the setting, else the newest one in the usual places, else "blender" on the PATH. */
async function findBlender(): Promise<{ path: string } | { problem: string }> {
  const set = blenderPath();
  if (set) {
    return await isFile(set) ? { path: set } : { problem: `The Blender program in the settings does not exist: ${set}. Choose another.` };
  }
  let versions: string[] = [];
  const programFiles = process.env['ProgramFiles'] ?? 'C:\\Program Files';
  if (process.platform === 'win32') {
    try {
      versions = (await vscode.workspace.fs.readDirectory(vscode.Uri.file(`${programFiles}\\Blender Foundation`)))
        .filter(([, type]) => type === vscode.FileType.Directory).map(([name]) => name);
    } catch { /* not installed there */ }
  }
  for (const candidate of blenderCandidates(process.platform, versions, programFiles)) {
    if (await isFile(candidate)) { return { path: candidate }; }
  }
  return await onPath('blender') ? { path: 'blender' }
    : { problem: 'Blender was not found. Install Blender (blender.org, free), or choose the Blender program if it is installed somewhere else.' };
}

async function isFile(path: string): Promise<boolean> {
  try {
    return (await vscode.workspace.fs.stat(vscode.Uri.file(path))).type === vscode.FileType.File;
  } catch {
    return false;
  }
}

/** True when the program starts from the PATH (tried with --version). */
function onPath(program: string): Promise<boolean> {
  return new Promise(resolve => execFile(program, ['--version'], { timeout: 20000, windowsHide: true }, error => resolve(!error)));
}

/** Runs Blender and reads the script's report; stops Blender when the user cancels. */
function runBlender(program: string, args: string[], token: vscode.CancellationToken): Promise<ClothResult | 'cancelled'> {
  return new Promise((resolve, reject) => {
    const child = execFile(program, args, { timeout: BLENDER_TIMEOUT_MS, maxBuffer: 50 * 1024 * 1024, windowsHide: true }, (error, stdout, stderr) => {
      if (token.isCancellationRequested) { resolve('cancelled'); return; }
      const text = `${stdout}\n${stderr}`;
      // The useful part of Blender's output, for the Brikstep output channel.
      log(text.split(/\r?\n/).filter(l => /BRIKSTEP|QuadriFlow|Error|Traceback|Warning/.test(l)).join('\n'));
      const result = readClothOutput(text);
      if ('error' in result) {
        reject(new Error(error && (error as { killed?: boolean }).killed ? 'Blender took too long and was stopped.' : result.error));
        return;
      }
      resolve(result);
    });
    token.onCancellationRequested(() => child.kill());
    child.on('error', error => reject(new Error(`Blender could not be started: ${errorMessage(error)}`)));
  });
}
