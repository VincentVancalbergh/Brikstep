/**
 * One consistent way to tell the user that something went wrong (see ASSUMPTIONS.md, error handling):
 *   - a short, friendly message as a VS Code notification,
 *   - the technical details in the "Brikstep" output channel (View > Output, then pick "Brikstep").
 * The caller usually also shows the friendly message inside its webview, next to what failed.
 */

import * as vscode from 'vscode';
import { BrikstepError, errorMessage } from './errors';

/** The "Brikstep" panel in VS Code's Output view. Created on first use. */
let channel: vscode.OutputChannel | undefined;

export function output(): vscode.OutputChannel {
  if (!channel) { channel = vscode.window.createOutputChannel('Brikstep'); }
  return channel;
}

/** Writes a line with the time in front to the output channel. */
export function log(message: string): void {
  output().appendLine(`[${new Date().toLocaleTimeString()}] ${message}`);
}

/**
 * Reports an error: logs everything, shows the friendly message, and returns that message so the
 * caller can also show it inline. `context` says what was being done, for example "Generating prompts".
 */
export function reportError(error: unknown, context: string): string {
  const message = errorMessage(error);
  log(`${context} failed: ${message}`);
  if (error instanceof BrikstepError && error.detail) { log(`  Details: ${error.detail}`); }
  if (error instanceof Error && !(error instanceof BrikstepError) && error.stack) { log(error.stack); }
  // Not awaited on purpose: the notification stays up while the code carries on.
  void vscode.window.showErrorMessage(`${context}: ${message}`, 'Show details').then(choice => {
    if (choice === 'Show details') { output().show(true); }
  });
  return message;
}
