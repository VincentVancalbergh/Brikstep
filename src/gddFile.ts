/**
 * Finding, creating, reading and changing the design document file (a `*.gdd.md` Markdown file).
 *
 * The file is the single source of truth (see ASSUMPTIONS.md). Every change follows the same path:
 *   1. read the current text of the file and parse it,
 *   2. change the parsed DesignDocument object,
 *   3. write the whole document back as Markdown.
 * If step 1 fails because the file was edited into something Brikstep cannot read, nothing is
 * written, so a manual edit is never overwritten.
 */

import * as vscode from 'vscode';
import { DesignDocument, createEmptyDesign } from './model/designDocument';
import { parseGdd, serializeGdd } from './gdd/markdown';
import { GddParseError } from './errors';

/** The file name ending that marks a design document. */
export const GDD_SUFFIX = '.gdd.md';

/** The custom editor that shows a design document as the Game Design UI (declared in package.json). */
export const GAME_DESIGN_VIEW_TYPE = 'brikstep.gameDesign';

/** Remembers the last design document used, so the workflows know which one to work on. */
let lastUsed: vscode.Uri | undefined;

export function rememberDocument(uri: vscode.Uri): void {
  lastUsed = uri;
}

/**
 * Finds the design document to work on: the last one used if it still exists, otherwise the only
 * `*.gdd.md` in the workspace, otherwise the user picks one or creates a new one.
 * Returns undefined when the user cancels.
 */
export async function chooseDesignDocument(options: { ask: boolean }): Promise<vscode.Uri | undefined> {
  if (lastUsed && !options.ask && await exists(lastUsed)) { return lastUsed; }

  const found = await vscode.workspace.findFiles(`**/*${GDD_SUFFIX}`, '**/node_modules/**', 50);
  if (found.length === 1 && !options.ask) { rememberDocument(found[0]); return found[0]; }

  // A quick pick is the small searchable list VS Code shows at the top of the window.
  const createItem = { label: '$(new-file) Create a new design document…', uri: undefined as vscode.Uri | undefined };
  const openItem = { label: '$(folder-opened) Open a design document from another folder…', uri: undefined as vscode.Uri | undefined };
  const items = [
    ...found.map(uri => ({ label: vscode.workspace.asRelativePath(uri), uri })),
    createItem,
    openItem,
  ];
  const picked = await vscode.window.showQuickPick(items, { placeHolder: 'Which design document?' });
  if (!picked) { return undefined; }
  let uri = picked.uri;
  if (picked === createItem) { uri = await createDesignDocument(); }
  if (picked === openItem) {
    const chosen = await vscode.window.showOpenDialog({ canSelectMany: false, filters: { 'Design document': ['md'] }, openLabel: 'Open design document' });
    uri = chosen?.[0];
  }
  if (uri) { rememberDocument(uri); }
  return uri;
}

/** Asks where to save a new design document and writes an empty one there. */
export async function createDesignDocument(): Promise<vscode.Uri | undefined> {
  const folder = vscode.workspace.workspaceFolders?.[0]?.uri;
  const target = await vscode.window.showSaveDialog({
    defaultUri: folder ? vscode.Uri.joinPath(folder, `game${GDD_SUFFIX}`) : undefined,
    filters: { 'Design document': ['md'] },
    saveLabel: 'Create design document',
  });
  if (!target) { return undefined; }
  // Make sure the name ends in .gdd.md, so VS Code opens it in the Game Design UI.
  const uri = target.path.endsWith(GDD_SUFFIX) ? target : target.with({ path: target.path.replace(/(\.md)?$/, GDD_SUFFIX) });
  await vscode.workspace.fs.writeFile(uri, Buffer.from(serializeGdd(createEmptyDesign()), 'utf8'));
  return uri;
}

/** Opens a design document in the Game Design UI, in the center of VS Code. */
export async function openInGameDesign(uri: vscode.Uri): Promise<void> {
  rememberDocument(uri);
  await vscode.commands.executeCommand('vscode.openWith', uri, GAME_DESIGN_VIEW_TYPE);
}

/** Opens a design document as plain Markdown text, for manual edits. */
export async function openAsText(uri: vscode.Uri): Promise<void> {
  await vscode.commands.executeCommand('vscode.openWith', uri, 'default');
}

/** Reads a text document as a design document. Returns the parse error instead of throwing it. */
export function readDesign(document: vscode.TextDocument): { design: DesignDocument } | { error: GddParseError } {
  try {
    return { design: parseGdd(document.getText()) };
  } catch (error) {
    if (error instanceof GddParseError) { return { error }; }
    throw error;
  }
}

/**
 * Changes a design document: parses the current text, lets `change` modify the object, and writes
 * the result back. The edit goes through VS Code's normal editing, so undo works and the tab shows
 * the file as changed. With `save: true` the file is also saved, which the pipelines use so that
 * finished results are on disk straight away.
 * Throws GddParseError (and writes nothing) when the current text cannot be read.
 */
export async function changeDesign(document: vscode.TextDocument, change: (design: DesignDocument) => void, options: { save: boolean }): Promise<DesignDocument> {
  const read = readDesign(document);
  if ('error' in read) { throw read.error; }
  change(read.design);
  const text = serializeGdd(read.design);
  if (text !== document.getText()) {
    // A WorkspaceEdit describes changes to files; here: replace the whole text of the document.
    const edit = new vscode.WorkspaceEdit();
    const whole = new vscode.Range(document.positionAt(0), document.positionAt(document.getText().length));
    edit.replace(document.uri, whole, text);
    await vscode.workspace.applyEdit(edit);
  }
  if (options.save && document.isDirty) { await document.save(); }
  return read.design;
}

async function exists(uri: vscode.Uri): Promise<boolean> {
  try {
    await vscode.workspace.fs.stat(uri);
    return true;
  } catch {
    return false;
  }
}
