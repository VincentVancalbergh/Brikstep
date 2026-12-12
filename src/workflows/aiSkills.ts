/**
 * "Create AI skills" in the AI models tab: writes Agent Skills into the project, so AI assistants
 * such as Claude Code or GitHub Copilot know how to edit the design document and help with the
 * workflows without breaking Brikstep's parser (the texts are in src/skills/skillTexts.ts).
 *
 * Each skill is a folder with a SKILL.md file and a copy of the checker script, which the
 * assistant runs to check its edits. The user chooses which assistants' folders to write to.
 */

import * as vscode from 'vscode';
import { skillFiles, SKILL_NAMES, CHECKER_PATH } from '../skills/skillTexts';
import { projectFolder } from '../workflowFiles';
import { log } from '../report';

/** The skills folders assistants look in, inside the project. */
const TARGETS = [
  { folder: '.claude/skills', label: 'Claude Code', detail: 'Claude Code reads project skills from .claude/skills.' },
  { folder: '.github/skills', label: 'GitHub Copilot', detail: 'GitHub Copilot in VS Code reads project skills from .github/skills.' },
];

export async function createAiSkills(extensionUri: vscode.Uri): Promise<string | undefined> {
  const project = projectFolder();
  if (!project) { throw new Error('Open the game\'s folder in VS Code first: the skills are written into the project.'); }

  type Pick = vscode.QuickPickItem & { folder?: string };
  const items: Pick[] = [
    ...TARGETS.map(t => ({ label: t.label, description: t.folder, detail: t.detail, folder: t.folder, picked: t.folder === '.claude/skills' })),
    { label: 'Another folder…', detail: 'For another assistant: choose the folder it reads skills from.' },
  ];
  const chosen = await vscode.window.showQuickPick(items, {
    canPickMany: true,
    title: 'Create AI skills: which assistants should get them?',
    placeHolder: 'Tick one or more, then press Enter',
  });
  if (!chosen || chosen.length === 0) { return undefined; }

  const folders: vscode.Uri[] = chosen.filter(c => c.folder).map(c => vscode.Uri.joinPath(project, c.folder!));
  if (chosen.some(c => !c.folder)) {
    const other = await vscode.window.showOpenDialog({ canSelectFolders: true, canSelectFiles: false, defaultUri: project, openLabel: 'Write the skills here' });
    if (other?.[0]) { folders.push(other[0]); }
  }
  if (folders.length === 0) { return undefined; }

  // Skills written earlier are replaced (they may have been edited by hand), so ask first.
  const existing: string[] = [];
  for (const folder of folders) {
    for (const name of SKILL_NAMES) {
      if (await exists(vscode.Uri.joinPath(folder, name, 'SKILL.md'))) { existing.push(vscode.workspace.asRelativePath(vscode.Uri.joinPath(folder, name))); }
    }
  }
  if (existing.length > 0) {
    const answer = await vscode.window.showWarningMessage('Replace the Brikstep skills that are already there?',
      { modal: true, detail: `These will be written again; changes made to them by hand are lost:\n${existing.join('\n')}` }, 'Replace');
    if (answer !== 'Replace') { return undefined; }
  }

  const checker = await vscode.workspace.fs.readFile(vscode.Uri.joinPath(extensionUri, 'out', 'tools', 'check-gdd.js'));
  const written: string[] = [];
  for (const folder of folders) {
    for (const file of skillFiles()) {
      await vscode.workspace.fs.writeFile(vscode.Uri.joinPath(folder, file.path), Buffer.from(file.content, 'utf8'));
    }
    for (const name of SKILL_NAMES) {
      await vscode.workspace.fs.writeFile(vscode.Uri.joinPath(folder, name, CHECKER_PATH), checker);
    }
    written.push(vscode.workspace.asRelativePath(folder));
  }
  log(`Wrote the Brikstep AI skills (${SKILL_NAMES.join(', ')}) to ${written.join(', ')}.`);

  const open = await vscode.window.showInformationMessage(
    `Brikstep skills written to ${written.join(' and ')}. Assistants that read that folder now know the design document format and the workflows.`, 'Open SKILL.md');
  if (open) { await vscode.window.showTextDocument(vscode.Uri.joinPath(folders[0], SKILL_NAMES[0], 'SKILL.md')); }
  return `Skills written to ${written.join(' and ')}.`;
}

async function exists(uri: vscode.Uri): Promise<boolean> {
  try { await vscode.workspace.fs.stat(uri); return true; } catch { return false; }
}
