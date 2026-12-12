/**
 * Opening Ollama's own app, where the user can download (pull) more models, and Ollama's model
 * library website, where they can browse which models exist.
 */

import * as vscode from 'vscode';
import { execFile } from 'child_process';

/** Ollama's searchable list of models. */
export const OLLAMA_LIBRARY_URL = 'https://ollama.com/search';

/**
 * Starts the Ollama app.
 *   - Windows: Ollama's installer registers "ollama://" links that start the app.
 *   - macOS: the app is started by name with the `open` command.
 *   - Linux: Ollama has no app there, so the model library website opens instead.
 * When the app cannot be started, the website opens, so the click always does something useful.
 */
export async function openOllamaApp(): Promise<void> {
  let opened = false;
  if (process.platform === 'win32') {
    // VS Code may ask the user once whether it may open the external app.
    opened = await vscode.env.openExternal(vscode.Uri.parse('ollama://'));
  } else if (process.platform === 'darwin') {
    opened = await new Promise<boolean>(resolve => execFile('open', ['-a', 'Ollama'], error => resolve(!error)));
  }
  if (!opened) {
    if (process.platform !== 'linux') {
      void vscode.window.showInformationMessage('The Ollama app could not be started, so its model library website is opened instead. Install Ollama from ollama.com if it is missing.');
    }
    await openOllamaLibrary();
  }
}

/** Opens Ollama's model library website in the browser. */
export async function openOllamaLibrary(): Promise<void> {
  await vscode.env.openExternal(vscode.Uri.parse(OLLAMA_LIBRARY_URL));
}
