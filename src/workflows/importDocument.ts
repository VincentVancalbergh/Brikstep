/**
 * GDD Import (README): lets the configured AI model convert an existing design document, written
 * in any layout, into Brikstep's Markdown format.
 *
 * Safety rules (ASSUMPTIONS.md, error handling):
 *   - the model's answer is only used when it parses as a valid design document,
 *   - the user confirms before the current document is replaced, and Ctrl+Z undoes it.
 */

import * as vscode from 'vscode';
import { createPreset } from '../model/presets';
import { parseGdd, serializeGdd } from '../gdd/markdown';
import { createBackend } from '../ai/operations';
import { AiError, GddParseError } from '../errors';
import { operationSettings, ollamaHost } from '../settings';
import { log } from '../report';
import type { Status } from '../shared/messages';

/** How much text the model may read and write at once (in tokens); imported documents can be long. */
const IMPORT_CONTEXT_TOKENS = 16384;

export async function importDesignDocument(target: vscode.TextDocument, showStatus: (status: Status | null) => void): Promise<void> {
  const picked = await vscode.window.showOpenDialog({
    canSelectMany: false,
    filters: { 'Text documents': ['md', 'txt', 'markdown'] },
    openLabel: 'Import',
    title: 'Choose the design document to import',
  });
  if (!picked) { return; }
  const source = Buffer.from(await vscode.workspace.fs.readFile(picked[0])).toString('utf8');

  const setting = operationSettings().import_design_document;
  showStatus({ kind: 'busy', message: `Converting ${vscode.workspace.asRelativePath(picked[0])} with ${setting.model}. This can take a few minutes…` });

  const markdown = await vscode.window.withProgress(
    { location: vscode.ProgressLocation.Notification, title: 'Importing design document', cancellable: false },
    async () => {
      const backend = createBackend(setting, ollamaHost(), IMPORT_CONTEXT_TOKENS);
      return backend.generate(buildImportPrompt(source));
    });

  // Models often wrap their answer in a ``` code block; take what is inside.
  const fenced = /```(?:markdown|md)?\s*\n([\s\S]*?)\n```/.exec(markdown);
  const text = (fenced ? fenced[1] : markdown).trim();
  let imported;
  try {
    imported = parseGdd(text);
  } catch (error) {
    log(`Import: the model's answer was:\n${text}`);
    const reason = error instanceof GddParseError ? error.message : String(error);
    throw new AiError(`The model's answer is not a valid design document (${reason}). Nothing was changed. Try again or choose a stronger model for "Import design document".`);
  }

  showStatus(null);
  const answer = await vscode.window.showWarningMessage(
    `Replace the current design document with the imported "${imported.name || 'Untitled game'}" (${imported.entities.length} entities, ${imported.levels.length} levels)? You can undo it with Ctrl+Z.`,
    { modal: true }, 'Replace');
  if (answer !== 'Replace') { return; }

  const edit = new vscode.WorkspaceEdit();
  edit.replace(target.uri, new vscode.Range(target.positionAt(0), target.positionAt(target.getText().length)), serializeGdd(imported));
  await vscode.workspace.applyEdit(edit);
  showStatus({ kind: 'info', message: 'Imported. Review the fields, then save with Ctrl+S.' });
}

/** The instruction for the model: the exact format (shown with an example) and the source text. */
function buildImportPrompt(source: string): string {
  const example = serializeGdd(createPreset('Platformer'));
  return [
    'Convert the game design notes below into a design document in EXACTLY the Markdown format of the example.',
    'Rules:',
    '- Use the same headings, in the same order, spelled exactly the same. Keep every "## " section, even if it stays empty.',
    '- Put each piece of information under the heading it belongs to. Do not invent information that is not in the notes.',
    '- Lists are "- item" bullets. Each entity is a "### " heading under "## Entities" with "- **ID:** short-id", optionally "- **Parent:** parent-id", then its "#### " sub-headings.',
    '- Levels are "### " headings under "## Levels"; their areas are "#### " headings below them.',
    '- Information that fits no heading goes into a final "## Notes" section.',
    '- Reply with the Markdown document only.',
    '',
    '=== EXAMPLE FORMAT ===',
    example,
    '=== NOTES TO CONVERT ===',
    source,
  ].join('\n');
}
