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
src/ai/comfyui.ts:
  export interface ComfyImageRef
  export function buildFluxWorkflow(prompt: string, seed: number, width = 768, height = 1024, filenamePrefix = 'brikstep'): Record<string, unknown>
  export class ComfyClient
  export async function generateImages(client: ComfyClient, workflows: Record<string, unknown>[], pollMs = 2000): Promise<Buffer[]>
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
src/pipeline/pipeline.ts:
  export type PipelineStepId = 'prompt' | 'conceptArt' | 'conceptSelection' | 'tPose' | 'model3d' | 'modelSelection' | 'skeleton' | 'skinning' | 'refinement';
  export const PIPELINE_STEPS: { id: PipelineStepId; label: string; description: string }[] = [
  export interface PipelineOption
  export interface EntityPipeline
  export function createEntityPipeline(entityId: string): EntityPipeline
  export function addOption(p: EntityPipeline, step: PipelineStepId, value: string): PipelineOption
  export function chooseOption(p: EntityPipeline, step: PipelineStepId, optionId: string): void
  export function advance(p: EntityPipeline): void
  export function goBack(p: EntityPipeline): void
  export function buildPromptRequest(entity: Entity, gameName: string): string
  export async function generatePromptOption(p: EntityPipeline, entity: Entity, gameName: string, backend: Backend): Promise<PipelineOption>
  export function chosenValue(p: EntityPipeline, step: PipelineStepId): string | undefined
  export async function generateConceptArtOptions(p: EntityPipeline, count: number, render: (prompt: string, seed: number) => Promise<string>): Promise<PipelineOption[]>
src/ui/panelHtml.ts:
  export function panelHtml(nonce: string): string
src/ui/pipelineHtml.ts:
  export function pipelineHtml(nonce: string, cspSource: string): string
=== END API SUMMARY ===



=== CURRENT src/extension.ts ===
// This file is the entry point for the Brikstep VS Code extension. It handles the activation and deactivation
// of the extension, registers commands, and provides webview views for the game design and entity pipeline.
// The activation function is called by VS Code when certain activation events specified in package.json occur.
// The deactivate function is called when the extension is being unloaded, allowing for cleanup.
// This file sets up two sidebar views (Game Design and Entity Pipeline), five commands (new, open, save, export, preset),
// and maintains an in-memory design document that is updated and persisted through these views and commands.

import * as vscode from 'vscode';
import { panelHtml } from './ui/panelHtml';
import { pipelineHtml } from './ui/pipelineHtml';
import { loadDesignFile, saveDesignFile } from './storage';
import { DesignDocument, Entity, createEmptyDesign, addEntity, addLevel, addArea, setMusic, removeLevelNode, updateEntity, reParentEntity, removeEntity } from './model/designDocument';
import { createPreset, presetNames } from './model/presets';
import { exportMarkdown } from './export';
import { OPERATION_NAMES, OPERATION_LABELS, PROVIDER_LABELS, withDefaults, listOllamaModels, OperationName, ProviderName, createBackend } from './ai/operations';
import { EntityPipeline, generatePromptOption, PIPELINE_STEPS, createEntityPipeline, chooseOption, advance, goBack, generateConceptArtOptions, chosenValue } from './pipeline/pipeline';
import { ComfyClient, buildFluxWorkflow } from './ai/comfyui';
import * as fs from 'fs';
import * as path from 'path';

let currentDesign: DesignDocument = createEmptyDesign();
let currentView: vscode.WebviewView | undefined;
let ollamaModels: string[] = [];
let imageStorageDir: string | undefined;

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
  operation?: string;
  provider?: string;
  model?: string;
  entityId?: string;
  optionId?: string;
}

/**
 * Reads AI settings from the user's settings.json.
 * @returns An object containing the Ollama host and operation settings.
 */
function readAiSettings() {
  const config = vscode.workspace.getConfiguration('brikstep');
  const ollamaHost = config.get<string>('ollamaHost', 'http://localhost:11434');
  const operations = withDefaults(config.get('operations'));
  return { ollamaHost, operations };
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
            const settings = readAiSettings();
            ollamaModels = await listOllamaModels(settings.ollamaHost);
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
          case 'setOperation':
            if (OPERATION_NAMES.includes(message.operation as OperationName) && PROVIDER_LABELS[message.provider as ProviderName]) {
              const settings = readAiSettings();
              const operations = { ...settings.operations };
              operations[message.operation as OperationName] = { provider: message.provider as ProviderName, model: message.model ?? '' };
              await vscode.workspace.getConfiguration('brikstep').update('operations', operations, vscode.ConfigurationTarget.Global);
              updateWebviewState();
            }
            break;
          case 'refreshModels':
            ollamaModels = await listOllamaModels(readAiSettings().ollamaHost);
            updateWebviewState();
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
  constructor(private readonly storageUri: vscode.Uri) {}

  /**
   * Resolves the webview view by setting its HTML content.
   * @param webviewView - The webview view to resolve.
   */
  resolveWebviewView(webviewView: vscode.WebviewView) {
    webviewView.webview.options = {
      enableScripts: true, // Enables scripts in the webview, allowing for interactive content.
      localResourceRoots: [this.storageUri] // Lists the folders the view may load files from.
    };

    const nonce = getNonce();
    webviewView.webview.html = pipelineHtml(nonce, webviewView.webview.cspSource); // Sets the HTML content of the webview.

    const handler = async (message: WebviewMessage) => {
      try {
        pipelineError = undefined; // Clear any previous error message.

        switch (message.command) {
          case 'pipelineReady':
            updatePipelineState();
            break;
          case 'pipelineSelectEntity':
            selectedPipelineEntityId = message.entityId;
            updatePipelineState();
            break;
          case 'pipelineGeneratePrompt':
            if (selectedPipelineEntityId) {
              const entity = currentDesign.entities.find(e => e.id === selectedPipelineEntityId);
              if (entity) {
                pipelineBusy = true;
                updatePipelineState();

                const settings = readAiSettings();
                const backend = createBackend(settings.operations.describe_entity, settings.ollamaHost);
                await generatePromptOption(getPipeline(selectedPipelineEntityId), entity, currentDesign.name, backend);
              }
            }
            break;
          case 'pipelineChoose':
            if (selectedPipelineEntityId && message.optionId) {
              chooseOption(getPipeline(selectedPipelineEntityId), getPipeline(selectedPipelineEntityId).currentStep, message.optionId);
            }
            break;
          case 'pipelineBack':
            if (selectedPipelineEntityId) {
              goBack(getPipeline(selectedPipelineEntityId));
            }
            break;
          case 'pipelineNext':
            if (selectedPipelineEntityId) {
              advance(getPipeline(selectedPipelineEntityId));
            }
            break;
          case 'pipelineGenerateConceptArt':
            if (selectedPipelineEntityId) {
              const entity = currentDesign.entities.find(e => e.id === selectedPipelineEntityId);
              if (entity) {
                const pipeline = getPipeline(selectedPipelineEntityId);
                pipelineBusy = true;
                updatePipelineState();

                const host = vscode.workspace.getConfiguration('brikstep').get<string>('comfyuiHost', 'http://127.0.0.1:8188');
                const client = new ComfyClient(host);
                const dir = path.join(imageStorageDir!, entity.id);
                fs.mkdirSync(dir, { recursive: true });

                await generateConceptArtOptions(pipeline, 4, async (prompt, seed) => {
                  const id = await client.queue(buildFluxWorkflow(prompt, seed, 768, 1024, 'brikstep'));
                  const [image] = await client.waitForImages(id);
                  const data = await client.download(image);
                  const file = path.join(dir, 'concept-' + Date.now() + '-' + seed + '.png');
                  fs.writeFileSync(file, data);
                  return file;
                });
              }
            }
            break;
        }
      } catch (error) {
        pipelineError = String(error); // Set the error message.
      } finally {
        pipelineBusy = false; // Ensure pipelineBusy is reset.
        updatePipelineState(); // Update the pipeline state after handling the message.
      }
    };

    const subscription = webviewView.webview.onDidReceiveMessage(handler); // Registers a message handler for messages from the webview.
    webviewView.onDidDispose(() => {
      subscription.dispose(); // Cleans up the message handler when the webview is disposed.
      pipelineView = undefined;
    });

    pipelineView = webviewView;
    updatePipelineState(); // Initialize the pipeline state.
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
    const settings = readAiSettings();
    currentView.webview.postMessage({
      type: 'state',
      design: currentDesign,
      presets: presetNames(),
      ai: {
        operations: settings.operations,
        operationLabels: OPERATION_LABELS,
        providerLabels: PROVIDER_LABELS,
        ollamaModels,
        ollamaHost: settings.ollamaHost
      }
    }); // Sends the current design document, presets, and AI settings to the webview.
  }

  updatePipelineState(); // Update the pipeline state when the design changes.
}

/**
 * Module-level state for the Entity Pipeline view.
 */
let pipelineView: vscode.WebviewView | undefined;
let selectedPipelineEntityId: string | undefined;
let pipelineBusy = false;
let pipelineError: string | undefined;

/**
 * Retrieves the pipeline for a given entity ID, creating it if it doesn't exist.
 * @param entityId - The ID of the entity.
 * @returns The pipeline for the entity.
 */
function getPipeline(entityId: string): EntityPipeline {
  if (!currentDesign.pipelines) {
    currentDesign.pipelines = {};
  }

  if (!currentDesign.pipelines[entityId]) {
    currentDesign.pipelines[entityId] = createEntityPipeline(entityId);
  }

  return currentDesign.pipelines[entityId];
}

/**
 * Updates the state of the Entity Pipeline view.
 */
function updatePipelineState() {
  if (pipelineView) {
    let selectedEntityId = selectedPipelineEntityId;

    if (!selectedEntityId || !currentDesign.entities.some(e => e.id === selectedEntityId)) {
      selectedEntityId = currentDesign.entities.length > 0 ? currentDesign.entities[0].id : undefined;
    }

    // Ensure the view and the extension agree on which entity is selected
    selectedPipelineEntityId = selectedEntityId;

    const selected = selectedEntityId ? getPipeline(selectedEntityId) : null;

    pipelineView.webview.postMessage({
      type: 'pipelineState',
      entities: currentDesign.entities.map(e => ({ id: e.id, name: e.name })),
      selectedEntityId,
      pipeline: selected,
      steps: PIPELINE_STEPS,
      busy: pipelineBusy,
      error: pipelineError,
      chosenPrompt: selected ? chosenValue(selected, 'prompt') ?? '' : '',
      imageUris: selected ? Object.fromEntries(selected.options.conceptArt?.map(option => [option.id, pipelineView.webview.asWebviewUri(vscode.Uri.file(option.value)).toString()]) ?? []) : {}
    });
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
  imageStorageDir = path.join(context.globalStorageUri.fsPath, 'images'); // Set the image storage directory to a private folder VS Code gives each extension.
  const gameDesignProvider = new GameDesignViewProvider(context.extensionUri);
  const entityPipelineProvider = new EntityPipelineViewProvider(context.globalStorageUri);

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
src/extension.ts(384,103): error TS18048: 'pipelineView' is possibly 'undefined'.
=== END ERRORS ===

Task for src/extension.ts:
One compile fix, keep everything else and all comments. In updatePipelineState, TypeScript reports that pipelineView is possibly undefined inside the `.map(option => ...)` callback (a module-level `let` could change before the callback runs, so the earlier `if (pipelineView)` check does not carry into it). At the start of updatePipelineState write `const view = pipelineView; if (!view) { return; }` and use `view` everywhere in the function instead of pipelineView (view.webview.postMessage, view.webview.asWebviewUri). Add a comment explaining why a local copy is needed.

Change only what the task asks, plus the comments required by the house rules. Return the complete file(s).
