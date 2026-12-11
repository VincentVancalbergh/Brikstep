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
src/ui/panelHtml.ts:
  export function panelHtml(nonce: string): string
src/ui/pipelineHtml.ts:
  export function pipelineHtml(nonce: string): string
=== END API SUMMARY ===

=== CONTEXT src/pipeline/pipeline.ts ===
/**
 * This file defines the data model and functions for the 'Description-to-3D-model pipeline'.
 * The pipeline consists of nine steps, each with options and a chosen option.
 * The pipeline allows users to iteratively refine the generation of a 3D model from a description.
 * Each step has a unique ID, label, and description. Options are stored with timestamps,
 * and the pipeline can advance or go back while maintaining the user's choices.
 */

// Import necessary types and interfaces
import { Entity } from '../model/designDocument';
import { Backend } from '../ai/operations';

// Define the type for pipeline step IDs
/**
 * Type representing the unique IDs of the pipeline steps.
 */
export type PipelineStepId = 'prompt' | 'conceptArt' | 'conceptSelection' | 'tPose' | 'model3d' | 'modelSelection' | 'skeleton' | 'skinning' | 'refinement';

// Define the pipeline steps with their labels and descriptions
/**
 * Array of pipeline steps with their IDs, labels, and descriptions.
 */
export const PIPELINE_STEPS: { id: PipelineStepId; label: string; description: string }[] = [
  { id: 'prompt', label: 'Description to prompt', description: 'Convert the entity description into a concise image-generation prompt.' },
  { id: 'conceptArt', label: 'Prompt to concept art', description: 'Generate concept art based on the prompt.' },
  { id: 'conceptSelection', label: 'Concept art selection', description: 'Select the best concept art from the generated options.' },
  { id: 'tPose', label: 'Concept art to T-pose', description: 'Create a T-pose model from the selected concept art.' },
  { id: 'model3d', label: 'T-pose to 3D model', description: 'Generate a full-body 3D model from the T-pose.' },
  { id: 'modelSelection', label: 'Model selection', description: 'Select the best 3D model from the generated options.' },
  { id: 'skeleton', label: 'Skeleton', description: 'Create a skeleton for the 3D model.' },
  { id: 'skinning', label: 'Skinning proposal', description: 'Propose a skinning for the 3D model.' },
  { id: 'refinement', label: 'Refinement', description: 'Refine the 3D model based on the proposed skinning.' },
];

// Define the interface for pipeline options
/**
 * Interface representing an option in the pipeline.
 */
export interface PipelineOption {
  id: string; // Unique ID for the option
  value: string; // Value of the option (text for prompt, file path for other steps)
  createdAt: string; // Timestamp when the option was created
}

// Define the interface for an entity pipeline
/**
 * Interface representing the pipeline for a specific entity.
 */
export interface EntityPipeline {
  entityId: string; // ID of the entity the pipeline is for
  currentStep: PipelineStepId; // Current step in the pipeline
  options: Partial<Record<PipelineStepId, PipelineOption[]>>; // Options for each step
  chosen: Partial<Record<PipelineStepId, string>>; // Chosen option for each step
}

// Module-level counter to avoid option ID collisions
let optionCounter = 0;

// Function to create a new entity pipeline
/**
 * Creates a new entity pipeline starting at the 'prompt' step with no options.
 * @param entityId - The ID of the entity the pipeline is for.
 * @returns A new EntityPipeline instance.
 */
export function createEntityPipeline(entityId: string): EntityPipeline {
  return {
    entityId,
    currentStep: 'prompt',
    options: {},
    chosen: {},
  };
}

// Function to add an option to a pipeline step
/**
 * Adds an option to a pipeline step.
 * @param p - The entity pipeline to add the option to.
 * @param step - The step ID to add the option to.
 * @param value - The value of the option.
 * @returns The newly added PipelineOption.
 */
export function addOption(p: EntityPipeline, step: PipelineStepId, value: string): PipelineOption {
  const optionId = `${step}-${Date.now()}-${++optionCounter}`;
  const option: PipelineOption = {
    id: optionId,
    value,
    createdAt: new Date().toISOString(),
  };

  if (!p.options[step]) {
    p.options[step] = [];
  }

  p.options[step]!.push(option);
  return option;
}

// Function to choose an option for a pipeline step
/**
 * Chooses an option for a pipeline step.
 * @param p - The entity pipeline to choose the option in.
 * @param step - The step ID to choose the option for.
 * @param optionId - The ID of the option to choose.
 * @throws Will throw an error if the option ID is not found among the step's options.
 */
export function chooseOption(p: EntityPipeline, step: PipelineStepId, optionId: string): void {
  const options = p.options[step];
  if (!options || !options.some(option => option.id === optionId)) {
    throw new Error('Option not found');
  }

  p.chosen[step] = optionId;
}

// Function to advance to the next step in the pipeline
/**
 * Advances to the next step in the pipeline.
 * @param p - The entity pipeline to advance.
 * @throws Will throw an error if there are options but none chosen, or if already at the last step.
 */
export function advance(p: EntityPipeline): void {
  if (p.options[p.currentStep] && !p.chosen[p.currentStep]) {
    throw new Error('Choose an option before continuing');
  }

  const currentStepIndex = PIPELINE_STEPS.findIndex(step => step.id === p.currentStep);
  if (currentStepIndex === -1) {
    throw new Error('Invalid current step');
  }

  if (currentStepIndex < PIPELINE_STEPS.length - 1) {
    p.currentStep = PIPELINE_STEPS[currentStepIndex + 1].id;
  } else {
    throw new Error('Already at the last step');
  }
}

// Function to go back to the previous step in the pipeline
/**
 * Goes back to the previous step in the pipeline.
 * @param p - The entity pipeline to go back.
 * @throws Will throw an error if already at the first step.
 */
export function goBack(p: EntityPipeline): void {
  const currentStepIndex = PIPELINE_STEPS.findIndex(step => step.id === p.currentStep);
  if (currentStepIndex === -1) {
    throw new Error('Invalid current step');
  }

  if (currentStepIndex > 0) {
    p.currentStep = PIPELINE_STEPS[currentStepIndex - 1].id;
  } else {
    throw new Error('Already at the first step');
  }
}

// Function to build the prompt request for the LLM
/**
 * Builds the prompt request for the LLM to generate a prompt.
 * @param entity - The entity to generate the prompt for.
 * @param gameName - The name of the game for style.
 * @returns The instruction sent to the LLM.
 */
export function buildPromptRequest(entity: Entity, gameName: string): string {
  return `Generate a concise image-generation prompt for a full-body character on a plain background based on the following entity description:
Name: ${entity.name}
Description: ${entity.description}
Visual Hints: ${entity.visualHints.join(', ')}
Animations: ${entity.animations.join(', ')}
Game Style: ${gameName}
Reply with the prompt only, without any explanation.`;
}

// Function to generate a prompt option using the backend
/**
 * Generates a prompt option using the backend.
 * @param p - The entity pipeline to generate the prompt for.
 * @param entity - The entity to generate the prompt for.
 * @param gameName - The name of the game for style.
 * @param backend - The backend to generate the prompt with.
 * @returns A promise that resolves to the generated PipelineOption.
 */
export async function generatePromptOption(p: EntityPipeline, entity: Entity, gameName: string, backend: Backend): Promise<PipelineOption> {
  const prompt = buildPromptRequest(entity, gameName);
  const response = await backend.generate(prompt);
  const trimmedResponse = response.trim();
  return addOption(p, 'prompt', trimmedResponse);
}

=== END src/pipeline/pipeline.ts ===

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
  const result: OperationSettings = {} as OperationSettings;
  for (const name of OPERATION_NAMES) {
    result[name] = { ...DEFAULT_OPERATION_SETTINGS[name], ...(partial?.[name] ?? {}) };
  }
  return result;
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

=== CONTEXT src/ui/pipelineHtml.ts ===
/**
 * This file returns the HTML for the '3D Entity Pipeline' sidebar webview in the Brikstep VS Code extension.
 * A webview is a sandboxed iframe that allows the extension to render custom HTML content.
 * The webview communicates with the extension using the postMessage API in both directions.
 * The script part of the webview is built using document.createElement to avoid conflicts with the outer TypeScript template string.
 * Elements are created using document.createElement to prevent XSS vulnerabilities.
 */

export function pipelineHtml(nonce: string): string {
  return `
    <!DOCTYPE html>
    <html lang="en">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">
        <title>Brikstep 3D Entity Pipeline</title>
        <style>
            body {
                font-family: var(--vscode-font-family);
                margin: 0;
                padding: 0;
                display: flex;
                flex-direction: column;
                height: 100vh;
                background-color: var(--vscode-background);
                color: var(--vscode-foreground);
            }
            .container {
                display: flex;
                flex: 1;
            }
            .sidebar {
                width: 300px;
                background-color: var(--vscode-sideBar-background);
                padding: 10px;
                overflow-y: auto;
            }
            .main-content {
                flex: 1;
                padding: 10px;
            }
            .form-group {
                margin-bottom: 10px;
            }
            label {
                display: block;
                margin-bottom: 5px;
                color: var(--vscode-input-placeholderForeground);
            }
            select, input, button {
                width: 100%;
                padding: 8px;
                box-sizing: border-box;
                background-color: var(--vscode-input-background);
                color: var(--vscode-input-foreground);
                border: 1px solid var(--vscode-input-border);
            }
            button {
                padding: 10px 15px;
                background-color: var(--vscode-button-background);
                color: var(--vscode-button-foreground);
                border: none;
                cursor: pointer;
            }
            button:hover {
                background-color: var(--vscode-button-backgroundHover);
            }
            .current {
                font-weight: bold;
                border-left: 4px solid var(--vscode-editorOverviewRulerErrorForeground);
            }
            .done {
                text-decoration: line-through;
                color: var(--vscode-textLink-foreground);
            }
            .chosen {
                background-color: var(--vscode-listHighlightBackground);
                color: var(--vscode-listHighlightForeground);
            }
            .error {
                color: var(--vscode-errorForeground);
                margin-top: 10px;
            }
        </style>
    </head>
    <body>
        <div class="container">
            <div class="sidebar">
                <h2>3D Entity Pipeline</h2>
                <p>Take an entity from a written description to a rigged 3D model, one step at a time.</p>

                <!-- Entity Selection -->
                <div class="form-group">
                    <label for="entitySelect">Entity:</label>
                    <select id="entitySelect"></select>
                </div>

                <!-- Steps -->
                <ol id="steps"></ol>

                <!-- Step Panel -->
                <div id="stepPanel">
                    <h3 id="stepLabel"></h3>
                    <p id="stepDescription"></p>
                    <div id="stepActions"></div>
                </div>

                <!-- Options -->
                <ul id="options"></ul>

                <!-- Navigation -->
                <div class="form-group">
                    <button id="backButton">Back</button>
                    <button id="nextButton">Next</button>
                </div>

                <!-- Error Message -->
                <div id="error" class="error"></div>
            </div>
            <div class="main-content">
                <!-- Placeholder for future content -->
            </div>
        </div>
        <script nonce="${nonce}">
            // Acquire the VS Code API to communicate with the extension
            const vscode = acquireVsCodeApi();

            // State
            let state = {
                entities: [],
                selectedEntityId: null,
                pipeline: null,
                steps: [],
                busy: false,
                error: null
            };

            // Wire static inputs
            function wireStaticInputs() {
                const entitySelect = document.getElementById('entitySelect');
                entitySelect.addEventListener('change', (event) => {
                    const entityId = event.target.value;
                    vscode.postMessage({ command: 'pipelineSelectEntity', entityId });
                });

                document.getElementById('backButton').addEventListener('click', () => {
                    vscode.postMessage({ command: 'pipelineBack' });
                });

                document.getElementById('nextButton').addEventListener('click', () => {
                    vscode.postMessage({ command: 'pipelineNext' });
                });
            }

            // Render entities
            function renderEntities(entities) {
                const entitySelect = document.getElementById('entitySelect');
                entitySelect.innerHTML = '';
                entities.forEach(entity => {
                    const option = document.createElement('option');
                    option.value = entity.id;
                    option.textContent = entity.name;
                    entitySelect.appendChild(option);
                });
            }

            // Render steps
            function renderSteps(steps, currentStep) {
                const stepsContainer = document.getElementById('steps');
                stepsContainer.innerHTML = '';
                steps.forEach(step => {
                    const li = document.createElement('li');
                    li.textContent = step.label;
                    if (step.id === currentStep) {
                        li.classList.add('current');
                    } else if (step.id < currentStep) {
                        li.classList.add('done');
                    }
                    stepsContainer.appendChild(li);
                });
            }

            // Render step panel
            function renderStepPanel(step, busy) {
                const stepLabel = document.getElementById('stepLabel');
                const stepDescription = document.getElementById('stepDescription');
                const stepActions = document.getElementById('stepActions');
                stepActions.innerHTML = '';

                stepLabel.textContent = step.label;
                stepDescription.textContent = step.description;

                if (step.id === 'prompt') {
                    const generateButton = document.createElement('button');
                    generateButton.textContent = busy ? 'Generating...' : 'Generate prompt';
                    generateButton.disabled = busy;
                    generateButton.addEventListener('click', () => {
                        vscode.postMessage({ command: 'pipelineGeneratePrompt' });
                    });
                    stepActions.appendChild(generateButton);
                } else {
                    const note = document.createElement('p');
                    note.textContent = 'This step is not available yet.';
                    stepActions.appendChild(note);
                }
            }

            // Render options
            function renderOptions(options, chosenOptionId) {
                const optionsContainer = document.getElementById('options');
                optionsContainer.innerHTML = '';
                options.forEach(option => {
                    const li = document.createElement('li');
                    const pre = document.createElement('pre');
                    pre.style.whiteSpace = 'pre-wrap';
                    pre.textContent = option.value;
                    li.appendChild(pre);

                    const chooseButton = document.createElement('button');
                    chooseButton.textContent = chosenOptionId === option.id ? 'Chosen' : 'Choose';
                    chooseButton.disabled = chosenOptionId === option.id;
                    chooseButton.addEventListener('click', () => {
                        vscode.postMessage({ command: 'pipelineChoose', optionId: option.id });
                    });
                    li.appendChild(chooseButton);

                    if (chosenOptionId === option.id) {
                        li.classList.add('chosen');
                    }

                    optionsContainer.appendChild(li);
                });
            }

            // Apply state
            function applyState(newState) {
                state = newState;

                if (state.entities.length === 0) {
                    document.getElementById('entitySelect').style.display = 'none';
                    document.getElementById('steps').style.display = 'none';
                    document.getElementById('stepPanel').style.display = 'none';
                    document.getElementById('options').style.display = 'none';
                    document.getElementById('backButton').style.display = 'none';
                    document.getElementById('nextButton').style.display = 'none';
                    document.getElementById('error').textContent = 'Add an entity in the Game Design view first.';
                    return;
                }

                document.getElementById('entitySelect').style.display = '';
                document.getElementById('steps').style.display = '';
                document.getElementById('stepPanel').style.display = '';
                document.getElementById('options').style.display = '';
                document.getElementById('backButton').style.display = '';
                document.getElementById('nextButton').style.display = '';
                document.getElementById('error').textContent = '';

                renderEntities(state.entities);
                if (state.selectedEntityId) {
                    const selectedEntity = state.entities.find(e => e.id === state.selectedEntityId);
                    if (selectedEntity) {
                        document.getElementById('entitySelect').value = selectedEntity.id;
                    }
                }

                if (state.pipeline) {
                    renderSteps(state.steps, state.pipeline.currentStep);
                    const currentStep = state.steps.find(step => step.id === state.pipeline.currentStep);
                    if (currentStep) {
                        renderStepPanel(currentStep, state.busy);
                    }

                    const currentOptions = state.pipeline.options[state.pipeline.currentStep] || [];
                    renderOptions(currentOptions, state.pipeline.chosen[state.pipeline.currentStep]);
                }

                if (state.error) {
                    document.getElementById('error').textContent = state.error;
                }
            }

            // Message listener for updates from the extension
            window.addEventListener('message', (event) => {
                const message = event.data;
                if (message.type === 'pipelineState') {
                    applyState(message);
                }
            });

            // Wire static inputs and send ready message
            wireStaticInputs();
            vscode.postMessage({ command: 'pipelineReady' });
        </script>
    </body>
    </html>
  `;
}

=== END src/ui/pipelineHtml.ts ===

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
import { OPERATION_NAMES, OPERATION_LABELS, PROVIDER_LABELS, withDefaults, listOllamaModels, OperationName, ProviderName } from './ai/operations';

let currentDesign: DesignDocument = createEmptyDesign();
let currentView: vscode.WebviewView | undefined;
let ollamaModels: string[] = [];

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
Replace the placeholder EntityPipelineViewProvider with a working one. Keep everything else and the comment style; comment the new code for a beginner.
1. Imports: pipelineHtml from './ui/pipelineHtml'; createEntityPipeline, chooseOption, advance, goBack, generatePromptOption, PIPELINE_STEPS from './pipeline/pipeline'; createBackend from './ai/operations'.
2. Module-level state: `let pipelineView: vscode.WebviewView | undefined;`, `let selectedPipelineEntityId: string | undefined;`, `let pipelineBusy = false;`, `let pipelineError: string | undefined;`.
3. `function getPipeline(entityId: string)` returns currentDesign.pipelines[entityId], creating currentDesign.pipelines and the entry with createEntityPipeline when missing.
4. `function updatePipelineState()`: if pipelineView is set, pick selectedPipelineEntityId (fall back to the first entity's id if it is unset or no longer exists), and post { type: 'pipelineState', entities: currentDesign.entities.map(e => ({ id: e.id, name: e.name })), selectedEntityId, pipeline: selected ? getPipeline(selected) : null, steps: PIPELINE_STEPS, busy: pipelineBusy, error: pipelineError }.
5. At the end of updateWebviewState(), call updatePipelineState() so renaming or adding entities in the Game Design view also refreshes the pipeline view.
6. EntityPipelineViewProvider.resolveWebviewView: set pipelineView = webviewView, enableScripts true, html = pipelineHtml(getNonce()), and handle messages inside try/catch (on error set pipelineError = String(error) and call updatePipelineState(); clear pipelineError at the start of each message):
   - 'pipelineReady': updatePipelineState().
   - 'pipelineSelectEntity': set selectedPipelineEntityId = message.entityId.
   - 'pipelineGeneratePrompt': find the selected entity; set pipelineBusy = true and updatePipelineState(); read settings with readAiSettings() and build the backend with createBackend(settings.operations.describe_entity, settings.ollamaHost); await generatePromptOption(getPipeline(id), entity, currentDesign.name, backend); in a finally block set pipelineBusy = false.
   - 'pipelineChoose': chooseOption(getPipeline(id), getPipeline(id).currentStep, message.optionId).
   - 'pipelineBack' / 'pipelineNext': goBack / advance on the selected pipeline.
   After every case call updatePipelineState(). Add `entityId?: string; optionId?: string;` to WebviewMessage.
Use the describe_entity operation for prompt generation and say so in a comment (it is the operation that turns an entity's description into text).

Change only what the task asks, plus the comments required by the house rules. Return the complete file(s).
