/**
 * The Game Design UI: a structured editor for a `*.gdd.md` design document, shown in the center of VS Code.
 *
 * It is a VS Code "custom text editor". VS Code keeps owning the file as a normal text document,
 * which gives saving (Ctrl+S), undo (Ctrl+Z), the unsaved-changes dot on the tab and hot exit for
 * free. This class only:
 *   - shows the document in a webview (the form built by src/webview/gameDesign.ts),
 *   - turns the webview's change messages into edits of the Markdown text (via gddFile.changeDesign),
 *   - re-sends the document to the webview whenever the text changes, also after a manual edit.
 */

import * as vscode from 'vscode';
import { treeItems, changeId, idFollowsName, addUiElement, updateUiElement, removeUiElement, addLevel, updateLevel, removeLevel, updateEntity, removeEntity, addEntity, addEvent, updateEvent, removeEvent, addQuest, updateQuest, removeQuest, moveInTree, VISUAL_TYPES, Entity } from '../model/designDocument';
import { uniqueId } from '../model/tree';
import { createPreset, presetNames } from '../model/presets';
import { isSimpleFieldKey, setField, SIMPLE_FIELDS } from '../model/fields';
import { slug } from '../gdd/markdown';
import { GameDesignFromWebview, GameDesignToWebview } from '../shared/messages';
import { changeDesign, readDesign, openAsText, rememberDocument } from '../gddFile';
import { webviewHtml } from './webviewHtml';
import { reportError, log } from '../report';
import { entitiesWithAssets, moveAssetFolder } from '../assetFolders';
import { foldedSections, saveFoldedSections } from '../uiState';
import { importDesignDocument } from './importDocument';
import { fullPath, missingFiles, nameOfFile, storedPath } from '../linkedFiles';
import type { LinkedFile } from '../model/designDocument';

export class GameDesignEditorProvider implements vscode.CustomTextEditorProvider {
  constructor(private readonly extensionUri: vscode.Uri) {}

  /** Called by VS Code each time a design document is opened in this editor. */
  async resolveCustomTextEditor(document: vscode.TextDocument, panel: vscode.WebviewPanel): Promise<void> {
    rememberDocument(document.uri);
    panel.webview.options = { enableScripts: true, localResourceRoots: [vscode.Uri.joinPath(this.extensionUri, 'out'), vscode.Uri.joinPath(this.extensionUri, 'media')] };
    panel.webview.html = webviewHtml(panel.webview, this.extensionUri, 'gameDesign', 'Game Design');

    const post = (message: GameDesignToWebview) => { void panel.webview.postMessage(message); };

    /** Sends the current document (or the reason it cannot be read) to the webview. */
    const sendState = async () => {
      const read = readDesign(document);
      if ('error' in read) {
        post({ type: 'parseError', message: read.error.message });
        return;
      }
      const gddPath = document.uri.fsPath;
      post({ type: 'state', design: read.design, presets: presetNames(), assetFolders: await entitiesWithAssets(gddPath),
        missingFiles: await missingFiles(gddPath, read.design) });
    };

    // Whenever the text changes (from this editor, from the concept art pipeline, or a manual edit
    // in a text tab), show the new state. Subscriptions are cleaned up when the tab closes.
    const changeSubscription = vscode.workspace.onDidChangeTextDocument(event => {
      if (event.document.uri.toString() === document.uri.toString()) { void sendState(); }
    });
    panel.onDidChangeViewState(() => { if (panel.active) { rememberDocument(document.uri); } });
    panel.onDidDispose(() => changeSubscription.dispose());

    panel.webview.onDidReceiveMessage(async (message: GameDesignFromWebview) => {
      try {
        post({ type: 'status', status: null });
        await this.handle(message, document, sendState, post);
      } catch (error) {
        post({ type: 'status', status: { kind: 'error', message: reportError(error, 'Game Design') } });
      }
    });
  }

  /**
   * Gives an entity a new ID, and renames its folder of generated files with it (assets/<id>/),
   * with git mv when Git tracks the files. The paths in the document follow, and the document is
   * saved at once, so the paths on disk and in the saved file always agree.
   */
  private async changeEntityId(document: vscode.TextDocument, id: string, newId: string, post: (m: GameDesignToWebview) => void): Promise<void> {
    // Check the new ID first, on a copy, so nothing on disk moves for an ID that is refused.
    const read = readDesign(document);
    if ('error' in read) { throw read.error; }
    changeId(read.design, 'entities', id, newId);

    const moved = await moveAssetFolder(document.uri.fsPath, id, newId);
    if (moved !== 'none') { log(`Renamed the folder assets/${id} to assets/${newId}${moved === 'git' ? ' with git mv' : ''}.`); }
    try {
      await changeDesign(document, d => changeId(d, 'entities', id, newId), { save: moved !== 'none' });
    } catch (error) {
      // The document could not be changed: put the folder back where the document expects it.
      if (moved !== 'none') { await moveAssetFolder(document.uri.fsPath, newId, id); }
      throw error;
    }
    if (moved !== 'none') {
      post({ type: 'status', status: { kind: 'info', message: `Renamed the folder assets/${id} to assets/${newId}${moved === 'git' ? ' with git mv' : ''}, and saved the design document.` } });
    }
  }

  /**
   * Lets the user pick a file for entry `index` of an item's Files list (a new entry when index is
   * past the end). The dialog opens in the folder of the file chosen before, else next to the
   * design document. The path is stored relative to the design document.
   */
  private async chooseFile(document: vscode.TextDocument, tree: 'ui' | 'levels' | 'entities', id: string, index: number): Promise<void> {
    const gddPath = document.uri.fsPath;
    const read = readDesign(document);
    if ('error' in read) { throw read.error; }
    const before = (treeItems(read.design, tree).find(i => i.id === id) as { files?: LinkedFile[] } | undefined)?.files?.[index];
    const start = before?.path ? vscode.Uri.file(fullPath(gddPath, before.path)) : vscode.Uri.joinPath(document.uri, '..');
    const picked = await vscode.window.showOpenDialog({ defaultUri: start, canSelectMany: false, openLabel: 'Link file' });
    if (!picked || picked.length === 0) { return; }
    const chosen = picked[0].fsPath;
    await changeDesign(document, d => {
      const item = treeItems(d, tree).find(i => i.id === id) as { files?: LinkedFile[] } | undefined;
      if (!item) { throw new Error('The item no longer exists.'); }
      const files = item.files ?? [];
      const entry = files[index] ?? { name: '', type: '', path: '' };
      entry.path = storedPath(gddPath, chosen);
      if (!entry.name.trim()) { entry.name = nameOfFile(chosen); }
      if (!files.includes(entry)) { files.push(entry); }
      item.files = files;
    }, { save: false });
  }

  /** Carries out one message from the webview. */
  private async handle(message: GameDesignFromWebview, document: vscode.TextDocument, sendState: () => Promise<void>,
                       post: (m: GameDesignToWebview) => void): Promise<void> {
    /** Shorthand: change the document without saving it (the user saves with Ctrl+S, like any file). */
    const change = (fn: Parameters<typeof changeDesign>[1]) => changeDesign(document, fn, { save: false });

    switch (message.type) {
      case 'ready':
        post({ type: 'folded', headings: foldedSections() });
        await sendState();
        break;
      case 'setFolded':
        await saveFoldedSections(message.headings);
        break;
      case 'setName':
        await change(d => { d.name = message.value.trim(); });
        break;
      case 'setField': {
        // Only fields from the shared list are accepted, and only with the right kind of value.
        if (!isSimpleFieldKey(message.key)) { throw new Error(`Unknown field ${message.key}`); }
        const field = SIMPLE_FIELDS.find(f => f.key === message.key)!;
        if ((field.kind === 'list') !== Array.isArray(message.value)) { throw new Error(`Wrong value type for ${field.label}`); }
        await change(d => setField(d, field.key, message.value));
        break;
      }
      case 'applyPreset': {
        const answer = await vscode.window.showWarningMessage(
          `Apply the "${message.name}" preset? It replaces every field of this design document. You can undo it with Ctrl+Z.`,
          { modal: true }, 'Apply preset');
        if (answer === 'Apply preset') {
          // Keep the name and any extra sections the user wrote; the preset fills in the rest.
          await change(d => {
            const preset = createPreset(message.name);
            Object.assign(d, preset, { name: d.name || preset.name, extraSections: d.extraSections });
          });
        }
        break;
      }
      case 'importDocument':
        await importDesignDocument(document, status => post({ type: 'status', status }));
        break;
      case 'openAsText':
        await openAsText(document.uri);
        break;
      case 'openWorkflow':
        await vscode.commands.executeCommand('brikstep.openWorkflow', message.id);
        break;
      case 'addUiElement':
        await change(d => { addUiElement(d, message.name.trim() || (message.parentId ? 'New part' : `UI element ${d.ui.length + 1}`), message.parentId); });
        break;
      case 'changeId':
        if (message.tree === 'entities') {
          await this.changeEntityId(document, message.id, message.newId, post);
        } else {
          await change(d => changeId(d, message.tree, message.id, message.newId));
        }
        break;
      case 'updateUiElement':
        await change(d => { updateUiElement(d, message.id, message.changes); if (message.changes.name !== undefined) { idFollowsName(d, 'ui', message.id); } });
        break;
      case 'removeUiElement': {
        const answer = await vscode.window.showWarningMessage('Remove this UI element? The elements inside it move up one step. You can undo it with Ctrl+Z.', { modal: true }, 'Remove');
        if (answer === 'Remove') { await change(d => removeUiElement(d, message.id)); }
        break;
      }
      case 'addLevel':
        await change(d => { addLevel(d, message.name.trim() || (message.parentId ? 'New area' : `Level ${d.levels.length + 1}`), message.parentId); });
        break;
      case 'updateLevel':
        await change(d => { updateLevel(d, message.id, message.changes); if (message.changes.name !== undefined) { idFollowsName(d, 'levels', message.id); } });
        break;
      case 'removeLevel': {
        const answer = await vscode.window.showWarningMessage('Remove this level? The levels inside it move up one step. You can undo it with Ctrl+Z.', { modal: true }, 'Remove');
        if (answer === 'Remove') { await change(d => removeLevel(d, message.id)); }
        break;
      }
      case 'moveTreeItem':
        await change(d => moveInTree(d, message.tree, message.id, message.targetId, message.position));
        break;
      case 'addEvent':
        await change(d => { addEvent(d, message.name.trim() || (message.parentId ? 'New event' : `Event ${d.events.length + 1}`), message.parentId); });
        break;
      case 'updateEvent':
        await change(d => { updateEvent(d, message.id, message.changes); if (message.changes.name !== undefined) { idFollowsName(d, 'events', message.id); } });
        break;
      case 'removeEvent': {
        const answer = await vscode.window.showWarningMessage('Remove this event? The events inside it move up one step, and quests that use it will say it is missing. You can undo it with Ctrl+Z.', { modal: true }, 'Remove');
        if (answer === 'Remove') { await change(d => removeEvent(d, message.id)); }
        break;
      }
      case 'addQuest':
        await change(d => { addQuest(d, message.name.trim() || (message.parentId ? 'New quest' : `Questchain ${d.quests.filter(q => !q.parentId).length + 1}`), message.parentId); });
        break;
      case 'updateQuest':
        await change(d => { updateQuest(d, message.id, message.changes); if (message.changes.name !== undefined) { idFollowsName(d, 'quests', message.id); } });
        break;
      case 'removeQuest': {
        const answer = await vscode.window.showWarningMessage('Remove this item? Removing a questchain also removes its quests. You can undo it with Ctrl+Z.', { modal: true }, 'Remove');
        if (answer === 'Remove') { await change(d => removeQuest(d, message.id)); }
        break;
      }
      case 'addEntity':
        await change(d => {
          const name = message.name.trim() || 'New entity';
          if (message.parentId && !d.entities.some(e => e.id === message.parentId)) { throw new Error('The parent entity no longer exists.'); }
          addEntity(d, { id: uniqueId(d.entities, slug(name)), name, description: '', visualHints: [], animations: [], soundEffects: [], mechanics: {},
            ...(message.parentId ? { parentId: message.parentId } : {}) });
        });
        break;
      case 'updateEntity': {
        const hasFolder = (await entitiesWithAssets(document.uri.fsPath)).includes(message.id);
        await change(d => {
          const { visualType, ...rest } = message.changes;
          const changes: Partial<Entity> = { ...rest };
          if (rest.files && rest.files.length === 0) { changes.files = undefined; }
          if (rest.name !== undefined) { changes.name = rest.name.trim() || 'Unnamed'; }
          updateEntity(d, message.id, changes);
          if (visualType !== undefined) {
            const entity = d.entities.find(e => e.id === message.id)!;
            if (visualType === '') { delete entity.visualType; } else if ((VISUAL_TYPES as readonly string[]).includes(visualType)) { entity.visualType = visualType; }
          }
          // A placeholder ID follows the new name, but never for an entity that already has a folder
          // of generated files: that folder is only renamed when the user changes the ID on purpose.
          if (rest.name !== undefined && !hasFolder) { idFollowsName(d, 'entities', message.id); }
        });
        break;
      }
      case 'chooseFile':
        await this.chooseFile(document, message.tree, message.id, message.index);
        break;
      case 'openFile': {
        const uri = vscode.Uri.file(fullPath(document.uri.fsPath, message.path));
        try {
          await vscode.workspace.fs.stat(uri);
        } catch {
          throw new Error(`The file ${message.path} does not exist (looked for ${uri.fsPath}).`);
        }
        await vscode.commands.executeCommand('vscode.open', uri);
        break;
      }
      case 'removeEntity': {
        const answer = await vscode.window.showWarningMessage('Remove this entity? Its children move up one level. You can undo it with Ctrl+Z.', { modal: true }, 'Remove');
        if (answer === 'Remove') { await change(d => removeEntity(d, message.id)); }
        break;
      }
    }
  }
}
