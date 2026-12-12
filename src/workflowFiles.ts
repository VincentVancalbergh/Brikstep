/**
 * Finding and checking the custom ComfyUI workflow files chosen for the image steps.
 * A chosen file is stored as a path relative to the project folder, so the project can be moved or
 * opened on another computer; a file outside the project is stored with its full path.
 */

import * as vscode from 'vscode';
import { ApiWorkflow, checkInputs, readApiWorkflow } from './ai/customWorkflow';
import { IMAGE_STEP_IO, ImageOperationName } from './ai/imageOperations';
import { errorMessage } from './errors';

/** The project folder, or undefined when VS Code has no folder open. */
export function projectFolder(): vscode.Uri | undefined {
  return vscode.workspace.workspaceFolders?.[0]?.uri;
}

/** Turns a stored workflow path into a file address. */
export function workflowUri(path: string): vscode.Uri {
  const isFull = /^([a-zA-Z]:[\\/]|[\\/])/.test(path);
  const folder = projectFolder();
  return isFull || !folder ? vscode.Uri.file(path) : vscode.Uri.joinPath(folder, path);
}

/** The path to store for a chosen file: relative to the project folder when it is inside it. */
export function workflowPathToStore(uri: vscode.Uri): string {
  const folder = projectFolder();
  if (folder && uri.fsPath.toLowerCase().startsWith(folder.fsPath.toLowerCase() + (process.platform === 'win32' ? '\\' : '/'))) {
    return vscode.workspace.asRelativePath(uri, false);
  }
  return uri.fsPath;
}

/**
 * Reads a step's custom workflow and checks that it has a place for everything the step gives it.
 * @throws ComfyError explaining what is wrong with the file.
 */
export async function loadWorkflow(operation: ImageOperationName, path: string): Promise<ApiWorkflow> {
  const uri = workflowUri(path);
  let text: string;
  try {
    text = Buffer.from(await vscode.workspace.fs.readFile(uri)).toString('utf8');
  } catch {
    throw new Error(`The custom workflow ${path} cannot be read. Was it moved or deleted? Choose it again in the AI models section of the Game Design tab.`);
  }
  const workflow = readApiWorkflow(text, path);
  checkInputs(workflow, IMAGE_STEP_IO[operation].needs, path);
  return workflow;
}

/** What is wrong with a step's custom workflow, for the AI models section; undefined when it is fine. */
export async function workflowProblem(operation: ImageOperationName, path: string): Promise<string | undefined> {
  try {
    await loadWorkflow(operation, path);
    return undefined;
  } catch (error) {
    return errorMessage(error);
  }
}
