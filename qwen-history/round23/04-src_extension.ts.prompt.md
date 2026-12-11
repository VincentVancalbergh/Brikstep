House rules for Brikstep (a VS Code extension written in TypeScript):
- Keep every existing `export` keyword. Anything another file imports must be exported.
- Tests live in src/test/ and import siblings with paths like "../storage" and "../model/designDocument" (never "../src/...").
- Tests use only: import { describe, it, beforeEach, afterEach } from "node:test"; import * as assert from "node:assert/strict";
- Runtime code uses only Node built-ins and the VS Code API. Use the global fetch, never node-fetch.
- Only src/extension.ts may import "vscode".
- IMPORTS: before answering, check that every type, interface and function you use is imported at the top of
  the file from the module that exports it (see the API summary). Missing imports have been the most common error.
- COMMENTS: the maker is new to TypeScript and VS Code extensions. Start the file with a short comment that explains
  what the file is for and how it fits into the extension. Give every exported function, interface and class a
  one or two sentence comment in plain English (JSDoc /** ... */ style). Add short inline comments before any
  block whose purpose is not obvious, and explain VS Code concepts (activation, commands, webviews, view providers,
  disposables, postMessage) the first time a file uses them. Do not comment trivial lines.
- Output format: for each file, a line `### FILE: <path>` and then the COMPLETE file in one fenced code block.
  Output nothing else.

=== API SUMMARY (exported symbols of each module) ===
src/export.ts:
  export function exportMarkdown(doc: DesignDocument): string
src/extension.ts:
  export function activate(context: vscode.ExtensionContext)
  export function deactivate() {}
src/storage.ts:
  export interface DesignFile
  export function parseDesign(json: string): DesignFile
  export function serializeDesign(designFile: DesignFile): string
  export async function loadDesignFile(filePath: string): Promise<DesignFile>
  export async function saveDesignFile(filePath: string, designFile: DesignFile): Promise<void>
src/ai/operations.ts:
  export interface Backend
  export class OllamaBackend implements Backend
  export class HostedBackend implements Backend
  export type OperationName = 'draft_mechanics' | 'generate_level_description' | 'write_store_copy' | 'describe_entity';
  export const OPERATION_NAMES: OperationName[] = [
  export const OPERATION_LABELS: Record<OperationName, string> =
  export type ProviderName = 'ollama' | 'ollama-cloud' | 'claude-code' | 'codex' | 'copilot' | 'gemini';
  export const PROVIDER_LABELS: Record<ProviderName, string> =
  export interface OperationSetting
  export type OperationSettings = Record<OperationName, OperationSetting>;
  export const DEFAULT_OPERATION_SETTINGS: OperationSettings =
  export function createBackend(setting: OperationSetting, ollamaHost: string): Backend
  export function withDefaults(partial: Partial<Record<string, Partial<OperationSetting>>> | undefined): OperationSettings
  export async function listOllamaModels(ollamaHost: string): Promise<string[]>
src/model/designDocument.ts:
  export interface DesignDocument
  export interface Level
  export interface Area
  export interface Entity
  export function createEmptyDesign(): DesignDocument
  export function addEntity(doc: DesignDocument, entity: Entity): void
  export function reParentEntity(doc: DesignDocument, id: string, newParentId: string | undefined): void
  export function entityChain(doc: DesignDocument, id: string): Entity[]
  export function addLevel(doc: DesignDocument, name: string): Level
  export function addArea(doc: DesignDocument, parentPath: number[], name: string): Area
  export function setMusic(doc: DesignDocument, path: number[], music: string | undefined): void
  export function removeLevelNode(doc: DesignDocument, path: number[]): void
  export function effectiveMusic(doc: DesignDocument, path: number[]): string | undefined
  export function updateEntity(doc: DesignDocument, id: string, changes: Partial<Omit<Entity, 'id' | 'parentId'>>): void
  export function removeEntity(doc: DesignDocument, id: string): void
  export function childEntities(doc: DesignDocument, parentId?: string): Entity[]
  export function effectiveMechanics(doc: DesignDocument, id: string): { [key: string]: any }
src/model/presets.ts:
  export const presetNames = (): string[] =>
  export function createPreset(name: string): DesignDocument
src/ui/panelHtml.ts:
  export function panelHtml(nonce: string): string
=== END API SUMMARY ===

=== CONTEXT src/ai/operations.ts ===
// This file defines the operations that can be performed using different backends.
// It includes the implementation of the OllamaBackend and a placeholder for the HostedBackend.
// The operations and their settings are driven by user configuration in VS Code settings.
// Each operation can use a different model and location as specified in the README.
// A backend is a service that can generate responses based on a given prompt.
// The OllamaBackend communicates with Ollama's /api/generate endpoint to generate responses.
// The HostedBackend is a placeholder for other AI services like Claude Code, Codex, Copilot, and Gemini.

// Define the backends
/**
 * Interface for a backend that can generate responses based on a prompt.
 */
export interface Backend {
  /**
   * Generates a response based on the given prompt.
   * @param prompt - The input prompt for the backend to generate a response.
   * @returns A promise that resolves to the generated response.
   */
  generate(prompt: string): Promise<string>;
}

/**
 * Backend implementation that communicates with Ollama's /api/generate endpoint.
 */
export class OllamaBackend implements Backend {
  private host: string;
  private model: string;

  /**
   * Constructs a new OllamaBackend instance.
   * @param host - The URL of the Ollama server.
   * @param model - The model ID to use for generating responses.
   */
  constructor(host: string = 'http://localhost:11434', model: string = 'qwen2.5-coder:14b') {
    this.host = host;
    this.model = model;
  }

  /**
   * Generates a response based on the given prompt.
   * @param prompt - The input prompt for the backend to generate a response.
   * @returns A promise that resolves to the generated response.
   */
  async generate(prompt: string): Promise<string> {
    const response = await fetch(this.host.replace(/\/$/, '') + '/api/generate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ model: this.model, prompt, stream: false }),
    });

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const data = (await response.json()) as { response: string };
    return data.response;
  }
}

/**
 * Placeholder backend for other AI services like Claude Code, Codex, Copilot, and Gemini.
 */
export class HostedBackend implements Backend {
  private provider: ProviderName;

  /**
   * Constructs a new HostedBackend instance.
   * @param provider - The name of the hosted provider.
   */
  constructor(provider: ProviderName) {
    this.provider = provider;
  }

  /**
   * Generates a response based on the given prompt.
   * @param _prompt - The input prompt for the backend to generate a response.
   * @returns A promise that resolves to the generated response.
   * @throws An error indicating that the method is not implemented.
   */
  async generate(_prompt: string): Promise<string> {
    throw new Error(PROVIDER_LABELS[this.provider] + ' is not supported yet');
  }
}

// Define operation names and labels
/**
 * Type representing the names of the operations.
 */
export type OperationName = 'draft_mechanics' | 'generate_level_description' | 'write_store_copy' | 'describe_entity';

/**
 * Array of operation names.
 */
export const OPERATION_NAMES: OperationName[] = [
  'draft_mechanics',
  'generate_level_description',
  'write_store_copy',
  'describe_entity',
];

/**
 * Record mapping operation names to their readable labels.
 */
export const OPERATION_LABELS: Record<OperationName, string> = {
  draft_mechanics: 'Draft mechanics',
  generate_level_description: 'Generate level description',
  write_store_copy: 'Write store copy',
  describe_entity: 'Describe entity',
};

// Define provider names and labels
/**
 * Type representing the names of the providers.
 */
export type ProviderName = 'ollama' | 'ollama-cloud' | 'claude-code' | 'codex' | 'copilot' | 'gemini';

/**
 * Record mapping provider names to their readable labels.
 */
export const PROVIDER_LABELS: Record<ProviderName, string> = {
  ollama: 'Ollama (local)',
  'ollama-cloud': 'Ollama Cloud',
  'claude-code': 'Claude Code',
  codex: 'Codex',
  copilot: 'Copilot',
  gemini: 'Gemini',
};

// Define operation settings
/**
 * Interface representing the settings for an operation.
 */
export interface OperationSetting {
  provider: ProviderName;
  model: string;
}

/**
 * Type representing the settings for all operations.
 */
export type OperationSettings = Record<OperationName, OperationSetting>;

/**
 * Default operation settings.
 */
export const DEFAULT_OPERATION_SETTINGS: OperationSettings = {
  draft_mechanics: { provider: 'ollama', model: 'qwen2.5-coder:14b' },
  generate_level_description: { provider: 'ollama', model: 'qwen2.5-coder:14b' },
  write_store_copy: { provider: 'ollama', model: 'qwen2.5-coder:14b' },
  describe_entity: { provider: 'ollama', model: 'qwen2.5-coder:14b' },
};

// Function to create a backend based on settings
/**
 * Creates a backend instance based on the given operation setting.
 * @param setting - The operation setting.
 * @param ollamaHost - The host URL for Ollama.
 * @returns A new backend instance.
 */
export function createBackend(setting: OperationSetting, ollamaHost: string): Backend {
  if (setting.provider === 'ollama') {
    return new OllamaBackend(ollamaHost, setting.model);
  } else {
    return new HostedBackend(setting.provider);
  }
}

// Function to fill missing settings with defaults
/**
 * Fills any missing operation or field in the user settings with the default settings.
 * @param partial - The partial user settings.
 * @returns The complete operation settings.
 */
export function withDefaults(partial: Partial<Record<string, Partial<OperationSetting>>> | undefined): OperationSettings {
  return {
    ...DEFAULT_OPERATION_SETTINGS,
    ...partial,
  };
}

// Function to list Ollama models
/**
 * Lists the available models from the Ollama server.
 * @param ollamaHost - The host URL for Ollama.
 * @returns A promise that resolves to an array of model names.
 */
export async function listOllamaModels(ollamaHost: string): Promise<string[]> {
  try {
    const response = await fetch(ollamaHost.replace(/\/$/, '') + '/api/tags');
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }
    const data = (await response.json()) as { models: { name: string }[] };
    return data.models.map(model => model.name);
  } catch {
    return [];
  }
}

=== END src/ai/operations.ts ===

=== CURRENT src/extension.ts ===
// This file is the entry point for the Brikstep VS Code extension. It handles the activation and deactivation
// of the extension, registers commands, and provides webview views for the game design and entity pipeline.
// The activation function is called by VS Code when certain activation events specified in package.json occur.
// The deactivate function is called when the extension is being unloaded, allowing for cleanup.
// This file sets up two sidebar views (Game Design and Entity Pipeline), five commands (new, open, save, export, preset),
// and maintains an in-memory design document that is updated and persisted through these views and commands.

import * as vscode from 'vscode';
import { panelHtml } from './ui/panelHtml';
import { loadDesignFile, saveDesignFile } from './storage';
import { DesignDocument, Entity, createEmptyDesign, addEntity, addLevel, addArea, setMusic, removeLevelNode, updateEntity, reParentEntity, removeEntity } from './model/designDocument';
import { createPreset, presetNames } from './model/presets';
import { exportMarkdown } from './export';

let currentDesign: DesignDocument = createEmptyDesign();
let currentView: vscode.WebviewView | undefined;

// Define TEXT_FIELDS constant with relevant fields for the design document.
const TEXT_FIELDS = ['name', 'pitch', 'coreLoop', 'genre', 'audience', 'tone', 'perspective', 'controls', 'engine', 'multiplayerModel', 'progressionAndEconomy', 'winLoseAndSaveRules', 'storyAndWorldSetting', 'scopeAndMilestones'];

/**
 * Interface describing messages from the webview.
 */
interface WebviewMessage {
  command: string;
  field?: string;
  value?: string;
  name?: string;
  id?: string;
  newParentId?: string;
  parentId?: string;
  path?: number[];
  changes?: Partial<Omit<Entity, 'id' | 'parentId'>>;
}

/**
 * A WebviewViewProvider for the Game Design view.
 */
class GameDesignViewProvider implements vscode.WebviewViewProvider {
  constructor(private readonly _extensionUri: vscode.Uri) {}

  /**
   * Resolves the webview view by setting its options and HTML content, and registering message handlers.
   * @param webviewView - The webview view to resolve.
   */
  resolveWebviewView(webviewView: vscode.WebviewView) {
    webviewView.webview.options = {
      enableScripts: true, // Enables scripts in the webview, allowing for interactive content.
    };

    const nonce = getNonce();
    webviewView.webview.html = panelHtml(nonce); // Sets the HTML content of the webview.

    const handler = async (message: WebviewMessage) => {
      try {
        switch (message.command) {
          case 'ready':
            updateWebviewState();
            break;
          case 'setPreset':
            currentDesign = createPreset(message.value ?? 'Blank');
            updateWebviewState();
            break;
          case 'setField':
            if (TEXT_FIELDS.includes(message.field ?? '')) {
              (currentDesign as any)[message.field!] = message.value ?? '';
              updateWebviewState();
            }
            break;
          case 'setList':
            if (message.field === 'designPillars' || message.field === 'globalSystems') {
              (currentDesign as any)[message.field!] = (message.value ?? '').split('\n').map(p => p.trim()).filter(p => p.length > 0);
              updateWebviewState();
            }
            break;
          case 'addLevel':
            if (message.name) {
              addLevel(currentDesign, message.name);
              updateWebviewState();
            }
            break;
          case 'addArea':
            if (message.path && message.name) {
              addArea(currentDesign, message.path, message.name);
              updateWebviewState();
            }
            break;
          case 'setMusic':
            if (message.path && message.value !== undefined) {
              setMusic(currentDesign, message.path, message.value);
              updateWebviewState();
            }
            break;
          case 'removeLevelNode':
            if (message.path) {
              removeLevelNode(currentDesign, message.path);
              updateWebviewState();
            }
            break;
          case 'addEntity':
            if (message.name !== undefined) {
              const newEntity: Entity = {
                id: Date.now().toString(36),
                name: message.name,
                description: '',
                visualHints: [],
                animations: [],
                soundEffects: [],
                mechanics: {},
                parentId: message.parentId
              };
              addEntity(currentDesign, newEntity);
              updateWebviewState();
            }
            break;
          case 'updateEntity':
            if (message.id && message.changes) {
              updateEntity(currentDesign, message.id, message.changes);
              updateWebviewState();
            }
            break;
          case 'reParentEntity':
            if (message.id !== undefined) {
              reParentEntity(currentDesign, message.id, message.newParentId);
              updateWebviewState();
            }
            break;
          case 'removeEntity':
            if (message.id) {
              removeEntity(currentDesign, message.id);
              updateWebviewState();
            }
            break;
          case 'runCommand':
            if (message.value && ['brikstep.new', 'brikstep.open', 'brikstep.save', 'brikstep.exportMarkdown'].includes(message.value)) {
              vscode.commands.executeCommand(message.value);
            }
            break;
        }
      } catch (error) {
        vscode.window.showErrorMessage((error as Error).message);
      }
    };

    const subscription = webviewView.webview.onDidReceiveMessage(handler); // Registers a message handler for messages from the webview.
    webviewView.onDidDispose(() => {
      subscription.dispose(); // Cleans up the message handler when the webview is disposed.
      currentView = undefined;
    });

    currentView = webviewView;
    updateWebviewState(); // Updates the webview state with the current design document.
  }
}

/**
 * A WebviewViewProvider for the Entity Pipeline view.
 */
class EntityPipelineViewProvider implements vscode.WebviewViewProvider {
  /**
   * Resolves the webview view by setting its HTML content.
   * @param webviewView - The webview view to resolve.
   */
  resolveWebviewView(webviewView: vscode.WebviewView) {
    webviewView.webview.html = `<h1>3D Entity Pipeline</h1><p>Planned and not implemented yet.</p>`;
  }
}

/**
 * Generates a nonce for use in Content Security Policy.
 * @returns A random nonce string.
 */
function getNonce() {
  let text = '';
  const possible = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  for (let i = 0; i < 32; i++) {
    text += possible.charAt(Math.floor(Math.random() * possible.length));
  }
  return text;
}

/**
 * Updates the webview state with the current design document and presets.
 */
function updateWebviewState() {
  if (currentView) {
    currentView.webview.postMessage({
      type: 'state',
      design: currentDesign,
      presets: presetNames()
    }); // Sends the current design document and presets to the webview.
  }
}

/**
 * Registers the commands for the extension.
 * @param context - The extension context.
 */
function registerCommands(context: vscode.ExtensionContext) {
  context.subscriptions.push(
    vscode.commands.registerCommand('brikstep.new', () => {
      currentDesign = createEmptyDesign(); // Creates a new empty design document.
      updateWebviewState(); // Updates the webview state.
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('brikstep.open', async () => {
      const options: vscode.OpenDialogOptions = {
        canSelectMany: false,
        openLabel: 'Open',
        filters: {
          'Design Files': ['json'],
        },
      };

      const fileUri = await vscode.window.showOpenDialog(options); // Shows an open dialog to select a design file.
      if (fileUri && fileUri[0]) {
        try {
          currentDesign = (await loadDesignFile(fileUri[0].fsPath)).design; // Loads the selected design file.
          updateWebviewState(); // Updates the webview state.
        } catch (error) {
          vscode.window.showErrorMessage(`Failed to open design file: ${(error as Error).message}`); // Shows an error message if loading fails.
        }
      }
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('brikstep.save', async () => {
      const options: vscode.SaveDialogOptions = {
        saveLabel: 'Save',
        filters: {
          'Design Files': ['json'],
        },
      };

      const fileUri = await vscode.window.showSaveDialog(options); // Shows a save dialog to save the design file.
      if (fileUri) {
        try {
          await saveDesignFile(fileUri.fsPath, { schemaVersion: 1, design: currentDesign }); // Saves the design file.
          vscode.window.showInformationMessage('Design saved successfully'); // Shows a success message.
        } catch (error) {
          vscode.window.showErrorMessage(`Failed to save design file: ${(error as Error).message}`); // Shows an error message if saving fails.
        }
      }
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('brikstep.exportMarkdown', async () => {
      const options: vscode.SaveDialogOptions = {
        saveLabel: 'Export',
        filters: {
          'Markdown Files': ['md'],
        },
      };

      const fileUri = await vscode.window.showSaveDialog(options); // Shows a save dialog to export the design as Markdown.
      if (fileUri) {
        try {
          const markdownContent = exportMarkdown(currentDesign); // Exports the design as Markdown.
          await vscode.workspace.fs.writeFile(fileUri, Buffer.from(markdownContent, 'utf8')); // Writes the Markdown content to a file.
          vscode.window.showInformationMessage('Design exported as Markdown'); // Shows a success message.
        } catch (error) {
          vscode.window.showErrorMessage(`Failed to export design as Markdown: ${(error as Error).message}`); // Shows an error message if exporting fails.
        }
      }
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('brikstep.preset', async () => {
      const selectedPreset = await vscode.window.showQuickPick(presetNames(), {
        placeHolder: 'Select a preset',
      }); // Shows a quick pick dialog to select a preset.
      if (selectedPreset) {
        currentDesign = createPreset(selectedPreset); // Creates a design document from the selected preset.
        updateWebviewState(); // Updates the webview state.
      }
    })
  );
}

/**
 * Activates the extension by registering webview view providers and commands.
 * @param context - The extension context.
 */
export function activate(context: vscode.ExtensionContext) {
  const gameDesignProvider = new GameDesignViewProvider(context.extensionUri);
  const entityPipelineProvider = new EntityPipelineViewProvider();

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider('brikstep.gameDesign', gameDesignProvider) // Registers the Game Design view provider.
  );

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider('brikstep.entityPipeline', entityPipelineProvider) // Registers the Entity Pipeline view provider.
  );

  registerCommands(context); // Registers the extension commands.
}

/**
 * Deactivates the extension.
 */
export function deactivate() {}

=== END src/extension.ts ===

=== TYPESCRIPT ERRORS IN src/extension.ts ===
(none reported)
=== END ERRORS ===

Task for src/extension.ts:
Connect the AI model settings to the sidebar. Keep everything else and the comment style; comment new code.
1. Import OPERATION_NAMES, OPERATION_LABELS, PROVIDER_LABELS, withDefaults, listOllamaModels, OperationName, ProviderName from './ai/operations'.
2. Add `function readAiSettings()` returning { ollamaHost, operations } where ollamaHost = vscode.workspace.getConfiguration('brikstep').get<string>('ollamaHost', 'http://localhost:11434') and operations = withDefaults(config.get('operations')). Explain that vscode.workspace.getConfiguration reads the user's settings.json.
3. Keep a module-level `let ollamaModels: string[] = [];`. In the 'ready' case, before sending state, set ollamaModels = await listOllamaModels(readAiSettings().ollamaHost).
4. updateWebviewState posts { type: 'state', design: currentDesign, presets: presetNames(), ai: { operations: settings.operations, operationLabels: OPERATION_LABELS, providerLabels: PROVIDER_LABELS, ollamaModels, ollamaHost: settings.ollamaHost } }.
5. Add message fields `operation?: string; provider?: string; model?: string;` to WebviewMessage, and a case 'setOperation': when operation is in OPERATION_NAMES and provider is a key of PROVIDER_LABELS, read the current operations, set operations[operation] = { provider, model: message.model ?? '' }, and save with `await vscode.workspace.getConfiguration('brikstep').update('operations', operations, vscode.ConfigurationTarget.Global)`. Then updateWebviewState(). Comment that ConfigurationTarget.Global stores it in the user's settings so it applies to every project.
6. Add a case 'refreshModels' that reloads ollamaModels and sends the state.

Change only what the task asks, plus the comments required by the house rules. Return the complete file(s).
