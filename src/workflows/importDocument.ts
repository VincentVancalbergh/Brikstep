/**
 * GDD Import (README): lets the configured AI model convert existing design notes, written in any
 * layout and possibly spread over several files, into Brikstep's design document.
 *
 * How it works:
 *   1. The user picks one or more files.
 *   2. A quick check makes sure Ollama is running and has the model (fails within seconds).
 *   3. Long files are split into parts that fit the model's context (see gdd/split.ts).
 *   4. The model converts each part on its own. Its answer streams in, and the progress
 *      notification shows the file, the part, how much text arrived and which section it is writing.
 *      Cancel stops the current answer; parts already converted are kept.
 *   5. Every converted part is merged into the current document with plain rules (see gdd/merge.ts):
 *      empty fields are filled and new items added; nothing existing is overwritten unless the user
 *      ticks it in the list of differences.
 *   6. One confirmation, then one edit. Ctrl+Z undoes the whole import.
 *
 * A model answer that is not a valid design document is never used (ASSUMPTIONS.md, error handling).
 */

import * as vscode from 'vscode';
import { DesignDocument } from '../model/designDocument';
import { parseGdd, serializeGdd } from '../gdd/markdown';
import { mergeDesign, MergeConflict } from '../gdd/merge';
import { estimateTokens, splitForModel } from '../gdd/split';
import { buildImportPrompt, readImportAnswer, IMPORT_NOTES_HEADING } from '../gdd/importPrompt';
import { checkProvider, contextTokensFor, createBackend, PROVIDER_LABELS } from '../ai/operations';
import { AiError, CancelledError, errorMessage } from '../errors';
import { readDesign } from '../gddFile';
import { operationSettings, ollamaHost } from '../settings';
import { log } from '../report';
import type { Status } from '../shared/messages';

/** How much text a local model may read and write at once (in tokens). Larger needs more graphics memory. */
const IMPORT_CONTEXT_TOKENS = 16384;

/** One piece of work for the model: a file, or one part of a long file. */
interface ImportPart {
  file: string;
  text: string;
  index: number;
  count: number;
}

export async function importDesignDocument(target: vscode.TextDocument, showStatus: (status: Status | null) => void): Promise<void> {
  const picked = await vscode.window.showOpenDialog({
    canSelectMany: true,
    filters: { 'Text documents': ['md', 'txt', 'markdown'] },
    openLabel: 'Import',
    title: 'Choose the design notes to import (you can select several files)',
  });
  if (!picked || picked.length === 0) { return; }

  const setting = operationSettings().import_design_document;
  showStatus({ kind: 'busy', message: `Checking that ${PROVIDER_LABELS[setting.provider]} can be used…` });
  await checkProvider(setting, ollamaHost());
  const contextTokens = contextTokensFor(setting.provider, IMPORT_CONTEXT_TOKENS);

  // Split every file into parts that fit, leaving half of the room for the model's answer.
  const overhead = estimateTokens(buildImportPrompt('', 'x', 1, 1));
  const partBudget = Math.floor((contextTokens - overhead) / 2);
  const parts: ImportPart[] = [];
  for (const uri of picked) {
    const text = Buffer.from(await vscode.workspace.fs.readFile(uri)).toString('utf8');
    const file = vscode.workspace.asRelativePath(uri);
    const pieces = splitForModel(text, partBudget);
    pieces.forEach((piece, i) => parts.push({ file, text: piece, index: i + 1, count: pieces.length }));
    if (pieces.length > 1) { log(`Import: ${file} is long, so it is imported in ${pieces.length} parts.`); }
  }
  if (parts.length === 0) {
    showStatus({ kind: 'info', message: 'The chosen files are empty. Nothing was changed.' });
    return;
  }

  const backend = createBackend(setting, ollamaHost(), IMPORT_CONTEXT_TOKENS);
  const converted: DesignDocument[] = [];
  const failures: string[] = [];
  let cancelled = false;
  let movedLines = 0;

  await vscode.window.withProgress(
    { location: vscode.ProgressLocation.Notification, title: 'Importing design notes', cancellable: true },
    async (progress, token) => {
      // An AbortController stops the request to the model when the user presses Cancel.
      const controller = new AbortController();
      token.onCancellationRequested(() => controller.abort());

      for (const [n, part] of parts.entries()) {
        if (token.isCancellationRequested) { cancelled = true; break; }
        const where = `${part.file}${part.count > 1 ? ` (part ${part.index} of ${part.count})` : ''}`;
        const prefix = parts.length > 1 ? `${n + 1} of ${parts.length}: ` : '';
        const started = Date.now();
        let lastReport = 0;
        const report = (text: string) => {
          const message = `${prefix}${where}: ${describeProgress(text, started)}`;
          progress.report({ message });
          showStatus({ kind: 'busy', message: `Importing ${message}` });
        };
        let lastText = '';
        report('');
        // While the model is still reading the notes, no text arrives; keep the clock ticking anyway.
        const clock = setInterval(() => { if (Date.now() - lastReport > 1000) { report(lastText); } }, 1000);
        try {
          const answer = await backend.generate(buildImportPrompt(part.text, part.file, part.index, part.count), {
            signal: controller.signal,
            // The answer arrives in small pieces; update the message at most twice a second.
            onText: text => { lastText = text; if (Date.now() - lastReport > 500) { lastReport = Date.now(); report(text); } },
          });
          const read = readImportAnswer(answer, where);
          converted.push(read.design);
          if (read.movedLines > 0) {
            movedLines += read.movedLines;
            log(`Import of ${where}: ${read.movedLines} line(s) did not fit the format and were kept under "${IMPORT_NOTES_HEADING}". The model's answer was:\n${answer}`);
          }
        } catch (error) {
          if (error instanceof CancelledError) { cancelled = true; break; }
          failures.push(`${where}: ${errorMessage(error)}`);
          log(`Import of ${where} failed: ${errorMessage(error)}`);
          if (error instanceof AiError && error.detail) { log(error.detail); }
          // A lost connection will fail for every following part too, so stop there.
          if (error instanceof AiError && /connection to Ollama was lost|not reachable/.test(error.message)) { break; }
        } finally {
          clearInterval(clock);
        }
        progress.report({ increment: 100 / parts.length });
      }
    });

  if (converted.length === 0) {
    showStatus(cancelled && failures.length === 0 ? { kind: 'info', message: 'Import cancelled. Nothing was changed.' } : null);
    if (failures.length > 0) {
      throw new AiError(`Nothing could be imported. ${failures[0]}${failures.length > 1 ? ` (and ${failures.length - 1} more; see the Brikstep output)` : ''}`);
    }
    return;
  }
  await mergeIntoDocument(target, converted, { done: converted.length, total: parts.length, failures, cancelled, movedLines }, showStatus);
}

/** Merges the converted parts into the document, asks the user to confirm, and applies it as one edit. */
async function mergeIntoDocument(target: vscode.TextDocument, designs: DesignDocument[],
  outcome: { done: number; total: number; failures: string[]; cancelled: boolean; movedLines: number }, showStatus: (status: Status | null) => void): Promise<void> {
  showStatus(null);
  // Merge into a copy of the document as it is now (the user may have edited it during the import).
  const read = readDesign(target);
  if ('error' in read) { throw read.error; }
  const version = target.version;
  const merged = structuredClone(read.design);
  const filled: string[] = [];
  const added: string[] = [];
  const conflicts: MergeConflict[] = [];
  for (const design of designs) {
    const summary = mergeDesign(merged, design);
    filled.push(...summary.filled);
    added.push(...summary.added);
    conflicts.push(...summary.conflicts);
  }

  const parts = `${outcome.done} of ${outcome.total} part${outcome.total === 1 ? '' : 's'}`;
  const lines = [
    `Converted ${parts}${outcome.cancelled ? ' (cancelled)' : ''}.`,
    outcome.failures.length > 0 ? `Failed: ${outcome.failures.length} (details in the Brikstep output).` : '',
    outcome.movedLines > 0 ? `${outcome.movedLines} line${outcome.movedLines === 1 ? '' : 's'} did not fit the format; they are kept under "${IMPORT_NOTES_HEADING}" at the end, to move by hand.` : '',
    filled.length > 0 ? `Fills in: ${listSome(filled)}.` : '',
    added.length > 0 ? `Adds: ${listSome(added)}.` : '',
    conflicts.length > 0 ? `${conflicts.length} field${conflicts.length === 1 ? ' differs' : 's differ'} from what you have; you choose next which to replace.` : '',
    'Nothing you wrote is removed. Ctrl+Z undoes the import.',
  ].filter(Boolean);
  if (filled.length === 0 && added.length === 0 && conflicts.length === 0) {
    showStatus({ kind: 'info', message: `${lines[0]} The notes contained nothing new for this design document.` });
    return;
  }
  const answer = await vscode.window.showInformationMessage('Merge the imported notes into this design document?', { modal: true, detail: lines.join('\n') }, 'Merge');
  if (answer !== 'Merge') { return; }

  if (conflicts.length > 0) {
    // A quick pick with checkboxes: each difference is one row; ticked rows take the imported text.
    const choice = await vscode.window.showQuickPick(
      conflicts.map(c => ({ label: c.label, description: `yours: ${short(c.current)}`, detail: `imported: ${short(c.imported)}`, conflict: c })),
      { canPickMany: true, title: 'Imported text that differs from yours', placeHolder: 'Tick the fields to replace with the imported text; unticked fields keep yours. Enter to finish, Escape to cancel the import.', ignoreFocusOut: true, matchOnDetail: true, matchOnDescription: true });
    if (!choice) { return; }
    choice.forEach(item => item.conflict.apply());
  }

  // Safety net: the merged document must be readable again after saving.
  const text = serializeGdd(merged);
  try {
    parseGdd(text);
  } catch (error) {
    throw new AiError('The merged design document turned out invalid, so nothing was changed. Please report this.', errorMessage(error));
  }
  if (target.version !== version) {
    throw new AiError('The design document changed while you were choosing. Nothing was changed; run the import again.');
  }
  const edit = new vscode.WorkspaceEdit();
  edit.replace(target.uri, new vscode.Range(target.positionAt(0), target.positionAt(target.getText().length)), text);
  await vscode.workspace.applyEdit(edit);
  showStatus({ kind: 'info', message: `Imported ${parts}. Review the fields, then save with Ctrl+S.` });
}

/** "2,345 characters received, writing Entities, 1:05". */
function describeProgress(text: string, started: number): string {
  const seconds = Math.round((Date.now() - started) / 1000);
  const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  if (!text) { return `the model is reading the notes… ${time}`; }
  const headings = text.match(/^#{2,3} .+$/gm);
  const section = headings ? `, writing ${headings[headings.length - 1].replace(/^#+\s*/, '')}` : '';
  return `${text.length.toLocaleString()} characters received${section}, ${time}`;
}

/** The first few items of a list, then "and N more". */
function listSome(items: string[]): string {
  return items.length <= 6 ? items.join(', ') : `${items.slice(0, 6).join(', ')} and ${items.length - 6} more`;
}

/** Shortens a long text for a one-line display. */
function short(text: string): string {
  const flat = text.replace(/\s+/g, ' ');
  return flat.length > 90 ? `${flat.slice(0, 90)}…` : flat;
}
