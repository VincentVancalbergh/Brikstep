/**
 * Opening ComfyUI's own web page, and the folders where ComfyUI keeps the models of each image step.
 * ComfyUI runs as a small web server, so "opening ComfyUI" means opening its address in the browser.
 */

import * as vscode from 'vscode';
import { ComfyClient } from '../ai/comfyui';
import { IMAGE_MODEL_KIND, IMAGE_OPERATION_NAMES, ImageOperationName } from '../ai/imageOperations';
import { comfyuiHost, comfyuiFolder, comfyuiStartCommand, saveComfyuiFolder } from '../settings';
import { findStartCommand, isLocalHost } from '../ai/comfyStart';
import { existsSync } from 'fs';

/** Opens ComfyUI's web page in the browser, after checking that ComfyUI is running. */
export async function openComfyUi(): Promise<void> {
  const host = comfyuiHost();
  if (!await new ComfyClient(host).isAvailable()) {
    void vscode.window.showWarningMessage(`ComfyUI is not running at ${host}. Start ComfyUI, or change its address in the Brikstep settings, and try again.`);
    return;
  }
  await vscode.env.openExternal(vscode.Uri.parse(host));
}

/**
 * Opens the folder where ComfyUI looks for the model of an image step, in the computer's file
 * manager (Explorer on Windows). New model files go there; ComfyUI needs a restart to see them.
 * Only possible when ComfyUI runs on this computer: the folder of a ComfyUI elsewhere is on that machine.
 */
export async function openComfyModelFolder(operation: string): Promise<void> {
  if (!IMAGE_OPERATION_NAMES.includes(operation as ImageOperationName)) { throw new Error(`Unknown image operation: ${operation}`); }
  const kind = IMAGE_MODEL_KIND[operation as ImageOperationName];
  if (!kind) { return; }   // a step without a built-in workflow has no model folder of its own
  const { folder } = kind;
  const host = comfyuiHost();
  if (!isLocalHost(host)) {
    void vscode.window.showInformationMessage(`ComfyUI runs on another computer (${host}), so its models/${folder} folder is on that computer.`);
    return;
  }
  const paths = (await new ComfyClient(host).folderPaths())[folder] ?? [];
  if (paths.length === 0) {
    void vscode.window.showWarningMessage(`ComfyUI did not say where its ${folder} folder is. Is it running at ${host}?`);
    return;
  }
  // ComfyUI may list several folders (older names, extra locations); prefer ".../models/<folder>" that exists.
  const existing: string[] = [];
  for (const path of paths) {
    try {
      await vscode.workspace.fs.stat(vscode.Uri.file(path));
      existing.push(path);
    } catch {
      // This folder does not exist; skip it.
    }
  }
  const best = existing.find(p => /[\\/]models[\\/]/.test(p) && p.replace(/[\\/]+$/, '').endsWith(folder)) ?? existing[0];
  if (!best) {
    void vscode.window.showWarningMessage(`None of ComfyUI's ${folder} folders exist yet: ${paths.join(', ')}`);
    return;
  }
  // A file:// address of a folder opens that folder in the file manager.
  await vscode.env.openExternal(vscode.Uri.file(best));
}

/** The terminal ComfyUI was started in, so pressing Start again does not start a second copy. */
let comfyTerminal: vscode.Terminal | undefined;

/** How long to wait for a freshly started ComfyUI to answer; loading its nodes can take a while. */
const START_TIMEOUT_MS = 3 * 60 * 1000;

/**
 * Starts ComfyUI on this computer in a VS Code terminal named "ComfyUI", where its output can be
 * read and where it can be stopped (close the terminal or press Ctrl+C in it). Then waits until
 * ComfyUI answers and calls `onReady`.
 *
 * How it is started: the custom command from the "brikstep.comfyuiStartCommand" setting if there is
 * one; otherwise Brikstep works out the command from the folder in "brikstep.comfyuiFolder", which
 * it asks for the first time.
 */
export async function startComfyUi(onReady: () => void): Promise<void> {
  const host = comfyuiHost();
  if (!isLocalHost(host)) {
    void vscode.window.showInformationMessage(`ComfyUI runs on another computer (${host}); Brikstep can only start ComfyUI on this computer.`);
    return;
  }
  const client = new ComfyClient(host);
  if (await client.isAvailable()) {
    void vscode.window.showInformationMessage(`ComfyUI is already running at ${host}.`);
    onReady();
    return;
  }

  // onDidCloseTerminal clears comfyTerminal; a terminal still listed here may still be loading.
  if (!comfyTerminal) {
    const custom = comfyuiStartCommand();
    if (custom) {
      // A custom command runs in the normal shell, exactly as the user typed it in the settings.
      comfyTerminal = vscode.window.createTerminal({ name: 'ComfyUI' });
      comfyTerminal.sendText(custom);
    } else {
      let folder = comfyuiFolder();
      if (!folder) {
        const picked = await vscode.window.showOpenDialog({ canSelectFolders: true, canSelectFiles: false, openLabel: 'Use this folder', title: 'Where is ComfyUI installed? (the folder with main.py, or the portable build folder)' });
        if (!picked) { return; }
        folder = picked[0].fsPath;
      }
      const command = findStartCommand(folder, host, existsSync, process.platform === 'win32');
      if (!command) {
        void vscode.window.showErrorMessage(`${folder} does not look like a ComfyUI installation (no main.py found). Choose the right folder in the "brikstep.comfyuiFolder" setting, or enter a custom command in "brikstep.comfyuiStartCommand".`, 'Open settings')
          .then(choice => { if (choice) { void vscode.commands.executeCommand('workbench.action.openSettings', 'brikstep.comfyui'); } });
        return;
      }
      if (folder !== comfyuiFolder()) { await saveComfyuiFolder(folder); }
      // shellPath runs ComfyUI itself as the terminal's program, so no shell quoting is involved.
      comfyTerminal = vscode.window.createTerminal({ name: 'ComfyUI', shellPath: command.program, shellArgs: command.args, cwd: command.cwd });
    }
    const terminal = comfyTerminal;
    const closed = vscode.window.onDidCloseTerminal(t => { if (t === terminal) { comfyTerminal = undefined; closed.dispose(); } });
  }
  comfyTerminal.show(true);   // true: show the terminal without moving the keyboard focus to it

  const ready = await vscode.window.withProgress(
    { location: vscode.ProgressLocation.Notification, title: 'Starting ComfyUI', cancellable: true },
    async (progress, token) => {
      const started = Date.now();
      while (!token.isCancellationRequested && Date.now() - started < START_TIMEOUT_MS) {
        if (!comfyTerminal) { return false; }   // the terminal was closed: ComfyUI stopped
        if (comfyTerminal.exitStatus) {
          // ComfyUI ended (for example with an error). Keep the terminal open so the error can be read,
          // but forget it, so the next Start begins a fresh copy.
          comfyTerminal = undefined;
          return false;
        }
        if (await client.isAvailable()) { return true; }
        progress.report({ message: `waiting for ComfyUI to answer at ${host} (${Math.round((Date.now() - started) / 1000)} s)…` });
        await new Promise(resolve => setTimeout(resolve, 2000));
      }
      return false;
    });
  if (ready) {
    void vscode.window.showInformationMessage('ComfyUI is running.');
    onReady();
  } else {
    void vscode.window.showWarningMessage('ComfyUI did not answer yet. Check the "ComfyUI" terminal for errors.');
  }
}
