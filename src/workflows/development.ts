/**
 * The Development item of the side bar (README: "Development Iteration"). For now it is a short
 * menu around the implementation plan (src/plan/implementationPlan.ts):
 *   - propose the plan from the design document (again, after the design changed: progress is kept),
 *   - open the plan,
 *   - copy the prompt for the next task, or for a chosen task, to paste into the AI assistant
 *     that builds the game.
 */

import * as vscode from 'vscode';
import { chooseDesignDocument, readDesign } from '../gddFile';
import { proposePlan, readPlan, nextTask, taskPrompt, planFileName, PlanEntry } from '../plan/implementationPlan';
import { log } from '../report';

export async function showDevelopmentMenu(): Promise<void> {
  const gddUri = await chooseDesignDocument({ ask: false });
  if (!gddUri) { return; }
  const gddName = gddUri.path.split('/').pop()!;
  const planUri = vscode.Uri.joinPath(gddUri, '..', planFileName(gddName));
  const planText = await readText(planUri);
  const entries = planText ? readPlan(planText) : [];
  const next = nextTask(entries);
  const done = entries.filter(e => e.status === 'done').length;

  type Item = vscode.QuickPickItem & { run: () => Promise<void> };
  const items: Item[] = [];
  if (planText) {
    items.push({
      label: '$(copy) Copy the prompt for the next task',
      description: next ? next.title : 'no task is ready',
      detail: next ? 'Paste it into the AI assistant that builds the game. It holds the guidelines, the task and the parts of the design document it needs.' : 'Every task is done, blocked, or waiting for a blocked task.',
      run: async () => { if (next) { await copyPrompt(gddUri, planUri, next); } },
    });
    items.push({ label: '$(list-selection) Copy the prompt for a task…', run: () => pickTask(gddUri, planUri, entries) });
    items.push({ label: '$(go-to-file) Open the plan', description: `${done} of ${entries.length} tasks done`, run: async () => { await vscode.window.showTextDocument(planUri); } });
  }
  items.push({
    label: planText ? '$(refresh) Propose the plan again' : '$(sparkle) Propose an implementation plan',
    detail: planText
      ? 'After the design document changed: tasks are updated, while each task\'s status and notes, the project facts, added tasks, questions and notes are kept.'
      : `Writes ${planFileName(gddName)} next to the design document: small tasks with guidelines, so a less capable model can build the game one task at a time.`,
    run: () => propose(gddUri, planUri, gddName, planText),
  });

  const picked = await vscode.window.showQuickPick(items, { title: `Development: ${vscode.workspace.asRelativePath(gddUri)}`, placeHolder: 'What do you want to do?' });
  await picked?.run();
}

async function propose(gddUri: vscode.Uri, planUri: vscode.Uri, gddName: string, previous: string | undefined): Promise<void> {
  const open = vscode.workspace.textDocuments.find(d => d.uri.toString() === planUri.toString());
  if (open?.isDirty) {
    throw new Error('The plan has unsaved changes. Save it first, so they are kept when the plan is proposed again.');
  }
  const doc = await design(gddUri);
  const today = new Date();
  const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const text = proposePlan(doc, gddName, date, previous);
  await vscode.workspace.fs.writeFile(planUri, Buffer.from(text, 'utf8'));
  const count = readPlan(text).length;
  log(`${previous ? 'Proposed the implementation plan again' : 'Proposed an implementation plan'}: ${vscode.workspace.asRelativePath(planUri)} (${count} tasks).`);
  await vscode.window.showTextDocument(planUri);
  vscode.window.showInformationMessage(`${vscode.workspace.asRelativePath(planUri)}: ${count} tasks. Review it, then use Development > Copy the prompt for the next task.`);
}

async function pickTask(gddUri: vscode.Uri, planUri: vscode.Uri, entries: PlanEntry[]): Promise<void> {
  const icons = { 'done': '$(pass-filled)', 'blocked': '$(error)', 'to do': '$(circle-large-outline)' };
  const picked = await vscode.window.showQuickPick(
    entries.map(e => ({ label: `${icons[e.status]} ${e.title}`, description: e.id, entry: e })),
    { placeHolder: 'Which task?', matchOnDescription: true });
  if (picked) { await copyPrompt(gddUri, planUri, picked.entry); }
}

async function copyPrompt(gddUri: vscode.Uri, planUri: vscode.Uri, entry: PlanEntry): Promise<void> {
  const planText = (await readText(planUri)) ?? '';
  const prompt = taskPrompt(planText, entry, await design(gddUri), vscode.workspace.asRelativePath(planUri), vscode.workspace.asRelativePath(gddUri));
  await vscode.env.clipboard.writeText(prompt);
  vscode.window.showInformationMessage(`Copied the prompt for "${entry.title}". Paste it into the AI assistant that builds the game.`);
}

/** The design document, read with Brikstep's parser (from the editor when it is open, so unsaved changes count). */
async function design(uri: vscode.Uri) {
  const read = readDesign(await vscode.workspace.openTextDocument(uri));
  if ('error' in read) { throw new Error(`The design document cannot be read: ${read.error.message}`); }
  return read.design;
}

async function readText(uri: vscode.Uri): Promise<string | undefined> {
  try { return Buffer.from(await vscode.workspace.fs.readFile(uri)).toString('utf8'); } catch { return undefined; }
}
