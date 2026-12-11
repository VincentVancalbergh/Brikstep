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
  export function pipelineHtml(nonce: string): string
=== END API SUMMARY ===



=== CURRENT src/ui/pipelineHtml.ts ===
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

=== TYPESCRIPT ERRORS IN src/ui/pipelineHtml.ts ===
(none reported)
=== END ERRORS ===

Task for src/ui/pipelineHtml.ts:
Show concept art, keep everything else (still NO backticks and NO ${ inside the <script>; createElement and textContent only):
1. Change the signature to `export function pipelineHtml(nonce: string, cspSource: string): string` and add `img-src ${cspSource};` to the Content-Security-Policy (this is outside the script, in the outer template). Comment that a webview may only show images from places the policy allows, and cspSource is the address VS Code uses for local files.
2. When the current step is 'conceptArt', show a 'Generate concept art (4 images)' button that sends { command: 'pipelineGenerateConceptArt' }, disabled with the text 'Generating...' while state.busy. Above it show the chosen prompt from state.chosenPrompt in a <pre>, or 'Choose a prompt in the previous step first.' when it is empty (and disable the button).
3. When rendering an option, if state.imageUris && state.imageUris[option.id] exists, show an <img> with that src (max-width: 100%, a 2px border that uses the accent color when the option is chosen) instead of the <pre>. Lay the options out in a two-column CSS grid when they are images.
4. The step-is-not-available note now applies only to steps other than 'prompt' and 'conceptArt'.

Change only what the task asks, plus the comments required by the house rules. Return the complete file(s).
