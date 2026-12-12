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
 *   5. The converted parts become a merge proposal (see gdd/mergeProposal.ts): a JSON file next to
 *      the design document that shows, for each part the notes talk about, the current text, what
 *      each file says, and a proposed result made with plain merge rules (gdd/merge.ts).
 *   6. The proposal opens in the merge proposal editor, where the user decides part by part and
 *      presses Apply. The design document does not change before that.
 *
 * A model answer that is not a valid design document is never used (ASSUMPTIONS.md, error handling).
 */

import * as vscode from 'vscode';
import { DesignDocument } from '../model/designDocument';
import { createProposal, writeProposal, PROPOSAL_SUFFIX } from '../gdd/mergeProposal';
import { GDD_SUFFIX } from '../gddFile';
import { MERGE_PROPOSAL_VIEW_TYPE } from './mergeProposalEditor';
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
  const converted: { source: string; design: DesignDocument }[] = [];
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
          converted.push({ source: where, design: read.design });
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

/** Turns the converted parts into a merge proposal file next to the design document and opens it. */
async function mergeIntoDocument(target: vscode.TextDocument, imports: { source: string; design: DesignDocument }[],
  outcome: { done: number; total: number; failures: string[]; cancelled: boolean; movedLines: number }, showStatus: (status: Status | null) => void): Promise<void> {
  showStatus(null);
  // Compare with the document as it is now (the user may have edited it during the import).
  const read = readDesign(target);
  if ('error' in read) { throw read.error; }

  const parts = `${outcome.done} of ${outcome.total} part${outcome.total === 1 ? '' : 's'}`;
  const notes = [
    outcome.cancelled ? `The import was cancelled after ${parts}.` : '',
    outcome.failures.length > 0 ? `${outcome.failures.length} part${outcome.failures.length === 1 ? '' : 's'} could not be converted: ${outcome.failures.join('; ')}` : '',
    outcome.movedLines > 0 ? `${outcome.movedLines} line${outcome.movedLines === 1 ? '' : 's'} did not fit the format; they are in the "${IMPORT_NOTES_HEADING}" part below, to move by hand.` : '',
  ].filter(Boolean);

  const designName = target.uri.path.split('/').pop()!;
  const proposal = createProposal(read.design, imports, designName, notes);
  if (proposal.sections.length === 0) {
    showStatus({ kind: 'info', message: `Converted ${parts}. The notes contained nothing new for this design document.` });
    return;
  }

  // "game.gdd.md" -> "game.import-2026-12-12-1430.merge.json", in the same folder.
  const now = new Date();
  const two = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}-${two(now.getHours())}${two(now.getMinutes())}`;
  const base = designName.endsWith(GDD_SUFFIX) ? designName.slice(0, -GDD_SUFFIX.length) : designName.replace(/\.[^.]*$/, '');
  const uri = vscode.Uri.joinPath(target.uri, '..', `${base}.import-${stamp}${PROPOSAL_SUFFIX}`);
  await vscode.workspace.fs.writeFile(uri, Buffer.from(writeProposal(proposal), 'utf8'));
  log(`Import: merge proposal saved as ${vscode.workspace.asRelativePath(uri)}.`);
  showStatus({ kind: 'info', message: `Converted ${parts}. Review the merge proposal that just opened, then press Apply there.` });
  await vscode.commands.executeCommand('vscode.openWith', uri, MERGE_PROPOSAL_VIEW_TYPE);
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
