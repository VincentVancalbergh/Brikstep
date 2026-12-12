/**
 * Opening ComfyUI's own web page, and the folders where ComfyUI keeps the models of each image step.
 * ComfyUI runs as a small web server, so "opening ComfyUI" means opening its address in the browser.
 */

import * as vscode from 'vscode';
import { ComfyClient } from '../ai/comfyui';
import { IMAGE_MODEL_KIND, IMAGE_OPERATION_NAMES, ImageOperationName } from '../ai/imageOperations';
import { comfyuiHost } from '../settings';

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
  const { folder } = IMAGE_MODEL_KIND[operation as ImageOperationName];
  const host = comfyuiHost();
  if (!isThisComputer(host)) {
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

/** True when the address points at this computer itself. */
function isThisComputer(host: string): boolean {
  try {
    return ['localhost', '127.0.0.1', '[::1]', '::1'].includes(new URL(host).hostname);
  } catch {
    return false;
  }
}
