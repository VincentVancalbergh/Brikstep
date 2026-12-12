/**
 * Small UI preferences Brikstep remembers per project (in VS Code's workspace storage, not in any
 * file of the project), such as which sections of the Game Design tab are folded away.
 */

import * as vscode from 'vscode';

let storage: vscode.Memento | undefined;

/** Called once by activate(). */
export function initUiState(context: vscode.ExtensionContext): void {
  storage = context.workspaceState;
}

const FOLDED_KEY = 'brikstep.gameDesign.foldedSections';

/** The headings of the Game Design sections the user folded away. */
export function foldedSections(): string[] {
  return storage?.get<string[]>(FOLDED_KEY) ?? [];
}

export async function saveFoldedSections(headings: string[]): Promise<void> {
  await storage?.update(FOLDED_KEY, headings);
}
