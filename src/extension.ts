/**
 * The entry point of the Brikstep extension. VS Code calls activate() the first time the user opens
 * the Brikstep side bar, runs a Brikstep command or opens a `*.gdd.md` design document.
 *
 * activate() only connects the parts; each part lives in its own file:
 *   - workflows/menu.ts              the side bar menu listing the workflows
 *   - workflows/aiModelsPanel.ts     the AI models tab (which model runs each step)
 *   - workflows/gameDesignEditor.ts  the Game Design tab (an editor for `*.gdd.md` files)
 *   - workflows/conceptArtPanel.ts   the Concept art tab
 *   - workflows/entities3dPanel.ts   the 3D Entities tab
 *   - workflows/soundEffectsPanel.ts the Sound Effects tab
 *   - workflows/texturingPanel.ts    the Texturing tab
 *   - workflows/clothPanel.ts        the 3D to cloth tab
 *   - workflows/development.ts       the Development menu (the implementation plan)
 *   - workflows/webviewHtml.ts       the "planned" page for workflows that are not built yet
 */

import * as vscode from 'vscode';
import { WORKFLOWS, WorkflowMenuProvider } from './workflows/menu';
import { MergeProposalEditorProvider, MERGE_PROPOSAL_VIEW_TYPE } from './workflows/mergeProposalEditor';
import { initUiState } from './uiState';
import { showDevelopmentMenu } from './workflows/development';
import { AiModelsPanel } from './workflows/aiModelsPanel';
import { GameDesignEditorProvider } from './workflows/gameDesignEditor';
import { ConceptArtPanel } from './workflows/conceptArtPanel';
import { Entities3dPanel } from './workflows/entities3dPanel';
import { TexturingPanel } from './workflows/texturingPanel';
import { ClothPanel } from './workflows/clothPanel';
import { SoundEffectsPanel } from './workflows/soundEffectsPanel';
import { plannedHtml } from './workflows/webviewHtml';
import { GAME_DESIGN_VIEW_TYPE, chooseDesignDocument, createDesignDocument, openInGameDesign } from './gddFile';
import { output, reportError } from './report';
import type { WorkflowId } from './shared/messages';

export function activate(context: vscode.ExtensionContext): void {
  initUiState(context);
  const extensionUri = context.extensionUri;

  /**
   * Registers a command and reports any error it throws in the usual friendly way.
   * Everything pushed to context.subscriptions is cleaned up when the extension stops.
   */
  const command = (id: string, run: (...args: any[]) => unknown) => {
    context.subscriptions.push(vscode.commands.registerCommand(id, async (...args: any[]) => {
      try {
        await run(...args);
      } catch (error) {
        reportError(error, 'Brikstep');
      }
    }));
  };

  context.subscriptions.push(
    output(),
    vscode.window.registerTreeDataProvider('brikstep.menu', new WorkflowMenuProvider()),
    // retainContextWhenHidden keeps the form alive when the user switches tabs, so nothing is rebuilt.
    vscode.window.registerCustomEditorProvider(GAME_DESIGN_VIEW_TYPE, new GameDesignEditorProvider(extensionUri),
      { webviewOptions: { retainContextWhenHidden: true } }),
    // Merge proposals written by GDD Import (*.merge.json).
    vscode.window.registerCustomEditorProvider(MERGE_PROPOSAL_VIEW_TYPE, new MergeProposalEditorProvider(extensionUri),
      { webviewOptions: { retainContextWhenHidden: true } }),
  );

  /** Planned workflows each get one tab; opening one again shows the existing tab. */
  const plannedPanels = new Map<WorkflowId, vscode.WebviewPanel>();

  command('brikstep.openWorkflow', async (id: WorkflowId) => {
    switch (id) {
      case 'aiModels':
        return AiModelsPanel.show(extensionUri);
      case 'gameDesign':
        return vscode.commands.executeCommand('brikstep.openGameDesign');
      case 'conceptArt':
        return ConceptArtPanel.show(extensionUri);
      case 'entities3d':
        return Entities3dPanel.show(extensionUri);
      case 'texturing':
        return TexturingPanel.show(extensionUri);
      case 'cloth':
        return ClothPanel.show(extensionUri);
      case 'soundEffects':
        return SoundEffectsPanel.show(extensionUri);
      case 'development':
        return showDevelopmentMenu();
    }
    const workflow = WORKFLOWS.find(w => w.id === id);
    if (!workflow) { throw new Error(`Unknown workflow ${id}`); }
    const existing = plannedPanels.get(id);
    if (existing) { existing.reveal(); return; }
    const panel = vscode.window.createWebviewPanel(`brikstep.${id}`, workflow.label, vscode.ViewColumn.Active,
      { localResourceRoots: [vscode.Uri.joinPath(extensionUri, 'media')] });
    panel.iconPath = new vscode.ThemeIcon(workflow.icon);
    panel.webview.html = plannedHtml(panel.webview, extensionUri, workflow.label, workflow.description);
    plannedPanels.set(id, panel);
    panel.onDidDispose(() => plannedPanels.delete(id));
  });

  command('brikstep.openGameDesign', async () => {
    const uri = await chooseDesignDocument({ ask: false });
    if (uri) { await openInGameDesign(uri); }
  });

  command('brikstep.newDesignDocument', async () => {
    const uri = await createDesignDocument();
    if (uri) { await openInGameDesign(uri); }
  });

  command('brikstep.openConceptArt', () => ConceptArtPanel.show(extensionUri));
  command('brikstep.showOutput', () => output().show());
}

/** Called when the extension stops. Everything is cleaned up through context.subscriptions. */
export function deactivate(): void {}
