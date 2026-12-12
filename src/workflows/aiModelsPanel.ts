/**
 * The AI models tab: chooses which model runs each AI operation (see src/webview/aiModels.ts).
 *
 * The choices are VS Code settings, so this is a plain tab and not an editor of a file: there is
 * nothing to save with Ctrl+S, every change is stored in the settings at once. It is first in the
 * side bar because the models are best set up before the other workflows are used.
 */

import * as vscode from 'vscode';
import type { AiModelsFromWebview, AiModelsToWebview } from '../shared/messages';
import { webviewHtml } from './webviewHtml';
import { aiState, saveOperation, saveImageOperation, forgetModelLists } from '../settings';
import { reportError } from '../report';
import { createAiSkills } from './aiSkills';
import { openOllamaApp, openOllamaLibrary } from './ollamaApp';
import { openComfyUi, openComfyModelFolder, startComfyUi } from './comfyApp';
import { chooseImageWorkflow, useBuiltInWorkflow, saveStarterWorkflow } from './imageSteps';

export class AiModelsPanel {
  private static current: AiModelsPanel | undefined;
  private readonly disposables: vscode.Disposable[] = [];

  static show(extensionUri: vscode.Uri): void {
    if (AiModelsPanel.current) {
      AiModelsPanel.current.panel.reveal();
      return;
    }
    const panel = vscode.window.createWebviewPanel('brikstep.aiModels', 'AI models', vscode.ViewColumn.Active, {
      enableScripts: true, retainContextWhenHidden: true,
      localResourceRoots: [vscode.Uri.joinPath(extensionUri, 'out'), vscode.Uri.joinPath(extensionUri, 'media')],
    });
    AiModelsPanel.current = new AiModelsPanel(panel, extensionUri);
  }

  private constructor(private readonly panel: vscode.WebviewPanel, private readonly extensionUri: vscode.Uri) {
    panel.iconPath = new vscode.ThemeIcon('hubot');
    panel.webview.html = webviewHtml(panel.webview, extensionUri, 'aiModels', 'AI models');
    this.disposables.push(
      panel.webview.onDidReceiveMessage(async (message: AiModelsFromWebview) => {
        try {
          this.post({ type: 'status', status: null });
          await this.handle(message);
        } catch (error) {
          this.post({ type: 'status', status: { kind: 'error', message: reportError(error, 'AI models') } });
        }
      }),
      // Settings changed elsewhere (for example in settings.json) show up here too.
      vscode.workspace.onDidChangeConfiguration(e => { if (e.affectsConfiguration('brikstep')) { void this.sendState(); } }),
    );
    panel.onDidDispose(() => {
      AiModelsPanel.current = undefined;
      this.disposables.forEach(d => d.dispose());
    });
  }

  private post(message: AiModelsToWebview): void {
    void this.panel.webview.postMessage(message);
  }

  private async sendState(): Promise<void> {
    this.post({ type: 'state', ai: await aiState() });
  }

  private async handle(message: AiModelsFromWebview): Promise<void> {
    switch (message.type) {
      case 'ready':
        await this.sendState();
        break;
      case 'createSkills': {
        const done = await createAiSkills(this.extensionUri);
        if (done) { this.post({ type: 'status', status: { kind: 'info', message: done } }); }
        break;
      }
      case 'refreshModels':
        // Ask Ollama, ComfyUI and Claude Code again which models there are.
        forgetModelLists();
        await this.sendState();
        break;
      case 'setOperation':
        await saveOperation(message.operation, message.provider, message.model);
        await this.sendState();
        break;
      case 'setImageOperation':
        await saveImageOperation(message.operation, message.model);
        await this.sendState();
        break;
      case 'chooseImageWorkflow':
        await chooseImageWorkflow(message.operation);
        await this.sendState();
        break;
      case 'useBuiltInWorkflow':
        await useBuiltInWorkflow(message.operation);
        await this.sendState();
        break;
      case 'saveStarterWorkflow':
        await saveStarterWorkflow(message.operation);
        await this.sendState();
        break;
      case 'openOllama':
        await openOllamaApp();
        break;
      case 'browseOllamaModels':
        await openOllamaLibrary();
        break;
      case 'startComfyUi':
        // When ComfyUI is up, send the state again so its installed models show up.
        await startComfyUi(() => { void this.sendState(); });
        break;
      case 'openComfyUi':
        await openComfyUi();
        break;
      case 'openComfyModelFolder':
        await openComfyModelFolder(message.operation);
        break;
    }
  }
}
