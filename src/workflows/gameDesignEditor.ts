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
import { addLevel, addArea, setMusic, removeLevelNode, renameLevelNode, updateEntity, reParentEntity, removeEntity, addEntity, VISUAL_TYPES, Entity } from '../model/designDocument';
import { createPreset, presetNames } from '../model/presets';
import { isSimpleFieldKey, setField, SIMPLE_FIELDS } from '../model/fields';
import { slug } from '../gdd/markdown';
import { GameDesignFromWebview, GameDesignToWebview } from '../shared/messages';
import { changeDesign, readDesign, openAsText, rememberDocument } from '../gddFile';
import { webviewHtml } from './webviewHtml';
import { aiState, saveOperation, saveImageOperation, forgetModelLists } from '../settings';
import { reportError } from '../report';
import { importDesignDocument } from './importDocument';
import { openOllamaApp, openOllamaLibrary } from './ollamaApp';
import { openComfyUi, openComfyModelFolder, startComfyUi } from './comfyApp';
import { chooseImageWorkflow, useBuiltInWorkflow, saveStarterWorkflow } from './imageSteps';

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
      post({ type: 'state', design: read.design, presets: presetNames(), ai: await aiState() });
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

  /** Carries out one message from the webview. */
  private async handle(message: GameDesignFromWebview, document: vscode.TextDocument, sendState: () => Promise<void>,
                       post: (m: GameDesignToWebview) => void): Promise<void> {
    /** Shorthand: change the document without saving it (the user saves with Ctrl+S, like any file). */
    const change = (fn: Parameters<typeof changeDesign>[1]) => changeDesign(document, fn, { save: false });

    switch (message.type) {
      case 'ready':
        await sendState();
        break;
      case 'refreshModels':
        // Ask Ollama, ComfyUI and Claude Code again which models there are.
        forgetModelLists();
        await sendState();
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
      case 'addLevel':
        await change(d => { addLevel(d, message.name.trim() || `Level ${d.levels.length + 1}`); });
        break;
      case 'addArea':
        if (message.path.length >= 4) { throw new Error('Areas can be nested at most three deep.'); }
        await change(d => { addArea(d, message.path, message.name.trim() || 'New area'); });
        break;
      case 'renameLevelNode':
        if (message.name.trim()) { await change(d => renameLevelNode(d, message.path, message.name.trim())); }
        break;
      case 'setMusic':
        await change(d => setMusic(d, message.path, message.music.trim() || undefined));
        break;
      case 'removeLevelNode':
        await change(d => removeLevelNode(d, message.path));
        break;
      case 'addEntity':
        await change(d => {
          const name = message.name.trim() || 'New entity';
          addEntity(d, { id: uniqueId(d.entities, slug(name)), name, description: '', visualHints: [], animations: [], soundEffects: [], mechanics: {} });
        });
        break;
      case 'updateEntity':
        await change(d => {
          const { visualType, ...rest } = message.changes;
          const changes: Partial<Entity> = { ...rest };
          if (rest.name !== undefined) { changes.name = rest.name.trim() || 'Unnamed'; }
          updateEntity(d, message.id, changes);
          if (visualType !== undefined) {
            const entity = d.entities.find(e => e.id === message.id)!;
            if (visualType === '') { delete entity.visualType; } else if ((VISUAL_TYPES as readonly string[]).includes(visualType)) { entity.visualType = visualType; }
          }
        });
        break;
      case 'reParentEntity':
        await change(d => reParentEntity(d, message.id, message.parentId));
        break;
      case 'removeEntity': {
        const answer = await vscode.window.showWarningMessage('Remove this entity? Its children move up one level. You can undo it with Ctrl+Z.', { modal: true }, 'Remove');
        if (answer === 'Remove') { await change(d => removeEntity(d, message.id)); }
        break;
      }
      case 'openOllama':
        await openOllamaApp();
        break;
      case 'browseOllamaModels':
        await openOllamaLibrary();
        break;
      case 'startComfyUi':
        // When ComfyUI is up, send the state again so its installed models show up.
        await startComfyUi(() => { void sendState(); });
        break;
      case 'openComfyUi':
        await openComfyUi();
        break;
      case 'openComfyModelFolder':
        await openComfyModelFolder(message.operation);
        break;
      case 'chooseImageWorkflow':
        await chooseImageWorkflow(message.operation);
        await sendState();
        break;
      case 'useBuiltInWorkflow':
        await useBuiltInWorkflow(message.operation);
        await sendState();
        break;
      case 'saveStarterWorkflow':
        await saveStarterWorkflow(message.operation);
        await sendState();
        break;
      case 'setImageOperation':
        await saveImageOperation(message.operation, message.model);
        await sendState();
        break;
      case 'setOperation':
        await saveOperation(message.operation, message.provider, message.model);
        await sendState();
        break;
    }
  }
}

/** Makes an ID that no other entity has yet: "slime", "slime-2", "slime-3", ... */
function uniqueId(entities: Entity[], base: string): string {
  let id = base;
  for (let n = 2; entities.some(e => e.id === id); n++) { id = `${base}-${n}`; }
  return id;
}
