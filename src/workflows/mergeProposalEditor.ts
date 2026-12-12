/**
 * The merge proposal editor: opens a `*.merge.json` file written by GDD Import in the center of
 * VS Code, showing for each part of the design the current text, what each imported file says,
 * and the proposed result (see src/gdd/mergeProposal.ts for the file itself).
 *
 * Like the Game Design tab, it is a VS Code "custom text editor": VS Code owns the JSON file as a
 * text document. Every button click and every pause in typing changes that text and saves the file
 * at once, so the proposal on disk always matches the screen and nothing is lost when the tab closes.
 * Apply writes the proposal into the design document (and saves it), then records in the JSON file
 * when that happened; after that the proposal can still be read but no longer changed.
 */

import * as vscode from 'vscode';
import { MergeProposal, readProposal, writeProposal, keepCurrent, useImported, addImported, applyProposal, ProposalSection } from '../gdd/mergeProposal';
import { MergeProposalFromWebview, MergeProposalToWebview } from '../shared/messages';
import { changeDesign, openInGameDesign, readDesign } from '../gddFile';
import { webviewHtml } from './webviewHtml';
import { reportError } from '../report';

export const MERGE_PROPOSAL_VIEW_TYPE = 'brikstep.mergeProposal';

export class MergeProposalEditorProvider implements vscode.CustomTextEditorProvider {
  constructor(private readonly extensionUri: vscode.Uri) {}

  async resolveCustomTextEditor(document: vscode.TextDocument, panel: vscode.WebviewPanel): Promise<void> {
    panel.webview.options = { enableScripts: true, localResourceRoots: [vscode.Uri.joinPath(this.extensionUri, 'out'), vscode.Uri.joinPath(this.extensionUri, 'media')] };
    panel.webview.html = webviewHtml(panel.webview, this.extensionUri, 'mergeProposal', 'Merge proposal');
    const post = (message: MergeProposalToWebview) => { void panel.webview.postMessage(message); };

    const sendState = () => {
      try {
        post({ type: 'state', proposal: readProposal(document.getText()) });
      } catch (error) {
        post({ type: 'state', error: (error as Error).message });
      }
    };
    const changeSubscription = vscode.workspace.onDidChangeTextDocument(event => {
      if (event.document.uri.toString() === document.uri.toString()) { sendState(); }
    });
    panel.onDidDispose(() => changeSubscription.dispose());

    // Messages are handled one after another, so two quick clicks never save over each other.
    let queue = Promise.resolve();
    panel.webview.onDidReceiveMessage((message: MergeProposalFromWebview) => {
      queue = queue.then(async () => {
        try {
          if (message.type !== 'editProposed') { post({ type: 'status', status: null }); }
          await this.handle(message, document, sendState, post);
        } catch (error) {
          post({ type: 'status', status: { kind: 'error', message: reportError(error, 'Merge proposal') } });
        }
      });
    });
  }

  private async handle(message: MergeProposalFromWebview, document: vscode.TextDocument, sendState: () => void,
                       post: (m: MergeProposalToWebview) => void): Promise<void> {
    /** Changes one section of the proposal and saves the file. */
    const changeSection = async (key: string, change: (section: ProposalSection) => void) => {
      const proposal = readProposal(document.getText());
      if (proposal.applied) { throw new Error('This proposal was already applied, so it can no longer be changed.'); }
      const section = proposal.sections.find(s => s.key === key);
      if (!section) { throw new Error('That part is no longer in the proposal.'); }
      change(section);
      await saveProposal(document, proposal);
    };

    switch (message.type) {
      case 'ready':
        sendState();
        break;
      case 'keepCurrent':
        await changeSection(message.key, keepCurrent);
        break;
      case 'useImported':
        await changeSection(message.key, s => useImported(s, message.index));
        break;
      case 'addImported':
        await changeSection(message.key, s => addImported(s, message.index));
        break;
      case 'editProposed':
        await changeSection(message.key, s => { s.proposed = message.text; });
        break;
      case 'openDocument':
        await openInGameDesign(designUri(document, readProposal(document.getText())));
        break;
      case 'openAsText':
        await vscode.commands.executeCommand('vscode.openWith', document.uri, 'default');
        break;
      case 'apply':
        await this.apply(document, post);
        break;
    }
  }

  /** Writes the proposal into the design document, saves both, and opens the design document. */
  private async apply(document: vscode.TextDocument, post: (m: MergeProposalToWebview) => void): Promise<void> {
    const proposal = readProposal(document.getText());
    if (proposal.applied) { throw new Error(`This proposal was already applied on ${new Date(proposal.applied).toLocaleString()}.`); }
    const uri = designUri(document, proposal);
    let gdd: vscode.TextDocument;
    try {
      gdd = await vscode.workspace.openTextDocument(uri);
    } catch {
      throw new Error(`The design document ${proposal.document} was not found next to this proposal.`);
    }
    const read = readDesign(gdd);
    if ('error' in read) { throw new Error(`The design document cannot be read, so nothing was changed: ${read.error.message}`); }
    // Try it on a copy first: when a proposed value cannot be read, nothing is changed.
    const changes = applyProposal(structuredClone(read.design), proposal);
    if (changes.length === 0) {
      post({ type: 'status', status: { kind: 'info', message: 'Every proposed value is the same as the current one, so the design document stays as it is.' } });
    } else {
      await changeDesign(gdd, design => { applyProposal(design, proposal); }, { save: true });
    }
    proposal.applied = new Date().toISOString();
    proposal.appliedSummary = changes;
    await saveProposal(document, proposal);
    if (changes.length > 0) {
      post({ type: 'status', status: { kind: 'info', message: `Applied: ${changes.length} part${changes.length === 1 ? '' : 's'} of the design document changed and saved. Ctrl+Z in the design document undoes it.` } });
      await openInGameDesign(uri);
    }
  }
}

/** The design document a proposal belongs to: its path is relative to the proposal's folder. */
function designUri(document: vscode.TextDocument, proposal: MergeProposal): vscode.Uri {
  return vscode.Uri.joinPath(document.uri, '..', proposal.document);
}

/** Replaces the proposal file's text and saves it. */
async function saveProposal(document: vscode.TextDocument, proposal: MergeProposal): Promise<void> {
  const text = writeProposal(proposal);
  if (text !== document.getText()) {
    const edit = new vscode.WorkspaceEdit();
    edit.replace(document.uri, new vscode.Range(document.positionAt(0), document.positionAt(document.getText().length)), text);
    await vscode.workspace.applyEdit(edit);
  }
  if (document.isDirty) { await document.save(); }
}
