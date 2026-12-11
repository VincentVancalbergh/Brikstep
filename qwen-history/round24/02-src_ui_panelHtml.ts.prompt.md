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



=== CURRENT src/ui/panelHtml.ts ===
/**
 * This file returns the HTML for the sidebar webview in the Brikstep VS Code extension.
 * A webview is a sandboxed iframe that allows the extension to render custom HTML content.
 * The webview communicates with the extension using the postMessage API in both directions.
 * The script part of the webview is built using + concatenation to avoid conflicts with the outer TypeScript template string.
 * Elements are created using document.createElement to prevent XSS vulnerabilities.
 */

export function panelHtml(nonce: string): string {
  return `
    <!DOCTYPE html>
    <html lang="en">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">
        <title>Brikstep Game Design</title>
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
            input, select, textarea {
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
            .entity-tree {
                margin-top: 10px;
            }
            .entity-tree ul {
                list-style-type: none;
                padding-left: 20px;
            }
            .entity-tree li {
                margin: 5px 0;
                cursor: grab;
            }
            .entity-tree li.selected {
                background-color: var(--vscode-listHighlightBackground);
            }
            .entity-edit {
                margin-top: 10px;
            }
            .entity-edit textarea {
                margin-bottom: 10px;
            }
            .drop-zone {
                border: 2px dashed var(--vscode-input-border);
                padding: 10px;
                margin-top: 10px;
                text-align: center;
            }
            .selected {
                background-color: var(--vscode-list-activeSelectionBackground);
                color: var(--vscode-list-activeSelectionForeground);
            }
            .ai-models {
                margin-top: 20px;
            }
            .ai-models .note {
                color: var(--vscode-foreground);
                font-size: 0.9em;
            }
        </style>
    </head>
    <body>
        <div class="container">
            <div class="sidebar">
                <h2>Game Design</h2>

                <!-- Preset Section -->
                <div class="form-group">
                    <label for="preset">Preset:</label>
                    <select id="preset"></select>
                    <button id="applyPreset">Apply preset</button>
                </div>

                <!-- Text Fields Section -->
                <div class="form-group">
                    <label for="name">Name:</label>
                    <input type="text" id="name">
                </div>
                <div class="form-group">
                    <label for="pitch">Pitch:</label>
                    <textarea id="pitch"></textarea>
                </div>
                <div class="form-group">
                    <label for="coreLoop">Core Loop:</label>
                    <textarea id="coreLoop"></textarea>
                </div>
                <div class="form-group">
                    <label for="genre">Genre:</label>
                    <input type="text" id="genre">
                </div>
                <div class="form-group">
                    <label for="audience">Audience:</label>
                    <input type="text" id="audience">
                </div>
                <div class="form-group">
                    <label for="tone">Tone:</label>
                    <input type="text" id="tone">
                </div>
                <div class="form-group">
                    <label for="perspective">Perspective:</label>
                    <input list="perspectives" id="perspective">
                    <datalist id="perspectives">
                        <option value="top-down">
                        <option value="side-on">
                        <option value="first-person">
                        <option value="third-person">
                        <option value="isometric">
                    </datalist>
                </div>
                <div class="form-group">
                    <label for="controls">Controls:</label>
                    <input type="text" id="controls">
                </div>
                <div class="form-group">
                    <label for="engine">Engine:</label>
                    <input type="text" id="engine">
                </div>
                <div class="form-group">
                    <label for="progressionAndEconomy">Progression and Economy:</label>
                    <textarea id="progressionAndEconomy"></textarea>
                </div>
                <div class="form-group">
                    <label for="winLoseAndSaveRules">Win/Lose and Save Rules:</label>
                    <textarea id="winLoseAndSaveRules"></textarea>
                </div>
                <div class="form-group">
                    <label for="storyAndWorldSetting">Story and World Setting:</label>
                    <textarea id="storyAndWorldSetting"></textarea>
                </div>
                <div class="form-group">
                    <label for="scopeAndMilestones">Scope and Milestones:</label>
                    <textarea id="scopeAndMilestones"></textarea>
                </div>

                <!-- Multiplayer Model Section -->
                <div class="form-group">
                    <label for="multiplayerModel">Multiplayer Model:</label>
                    <select id="multiplayerModel">
                        <option value="singleplayer">Singleplayer</option>
                        <option value="singleplayer-prepared">Singleplayer, prepared for possible multiplayer later</option>
                        <option value="session-based">Session-based multiplayer</option>
                        <option value="mmo">MMO with a server</option>
                        <option value="other">Other</option>
                    </select>
                </div>

                <!-- List Fields Section -->
                <div class="form-group">
                    <label for="designPillars">Design Pillars (3-5):</label>
                    <textarea id="designPillars" placeholder="Enter three to five pillars, one per line"></textarea>
                </div>
                <div class="form-group">
                    <label for="globalSystems">Global Systems:</label>
                    <textarea id="globalSystems" placeholder="Enter global systems, one per line"></textarea>
                </div>

                <!-- Levels Section -->
                <div class="form-group">
                    <label>Levels:</label>
                    <ul id="levels"></ul>
                    <input type="text" id="newLevelName" placeholder="New Level Name">
                    <button id="addLevel">Add Level</button>
                </div>

                <!-- Entities Section -->
                <div class="form-group">
                    <label>Entities:</label>
                    <ul id="entityTree" class="entity-tree"></ul>
                    <div id="topLevelDrop" class="drop-zone">Drop an entity here to move it to the top level</div>
                    <input type="text" id="newEntityName" placeholder="New Entity Name">
                    <button id="addEntity">Add Entity</button>
                </div>

                <!-- AI models Section -->
                <div class="form-group ai-models">
                    <h3>AI models</h3>
                    <p>Choose which model runs each operation and where it runs.</p>
                    <div id="aiOperations"></div>
                    <datalist id="ollamaModelList"></datalist>
                    <button id="refreshModels">Refresh models</button>
                </div>

                <!-- Actions Section -->
                <div class="form-group">
                    <button id="newDesign">New</button>
                    <button id="openDesign">Open</button>
                    <button id="saveDesign">Save</button>
                    <button id="exportMarkdown">Export Markdown</button>
                </div>
            </div>
            <div class="main-content">
                <!-- Entity Edit Panel -->
                <div id="entityEdit" class="entity-edit">
                    <h3>Entity Details</h3>
                    <label for="entityName">Name:</label>
                    <input type="text" id="entityName">
                    <label for="entityDescription">Description:</label>
                    <textarea id="entityDescription"></textarea>
                    <label for="entityVisualHints">Visual Hints:</label>
                    <textarea id="entityVisualHints"></textarea>
                    <label for="entityAnimations">Animations:</label>
                    <textarea id="entityAnimations"></textarea>
                    <label for="entitySoundEffects">Sound Effects:</label>
                    <textarea id="entitySoundEffects"></textarea>
                    <label for="entityMechanics">Mechanics:</label>
                    <textarea id="entityMechanics"></textarea>
                    <button id="removeEntity">Remove</button>
                </div>
            </div>
        </div>
        <script nonce="${nonce}">
            // Acquire the VS Code API to communicate with the extension
            const vscode = acquireVsCodeApi();

            // State
            let currentDesign = null;
            let selectedEntityId = null;
            let draggedEntityId = null;

            // Wire static inputs
            function wireStaticInputs() {
                const textFields = ['name', 'pitch', 'coreLoop', 'genre', 'audience', 'tone', 'perspective', 'controls', 'engine', 'progressionAndEconomy', 'winLoseAndSaveRules', 'storyAndWorldSetting', 'scopeAndMilestones'];
                textFields.forEach(field => {
                    document.getElementById(field).addEventListener('change', (event) => {
                        vscode.postMessage({ command: 'setField', field, value: event.target.value });
                    });
                });

                document.getElementById('multiplayerModel').addEventListener('change', (event) => {
                    vscode.postMessage({ command: 'setField', field: 'multiplayerModel', value: event.target.value });
                });

                const listFields = ['designPillars', 'globalSystems'];
                listFields.forEach(field => {
                    document.getElementById(field).addEventListener('change', (event) => {
                        vscode.postMessage({ command: 'setList', field, value: event.target.value });
                    });
                });

                document.getElementById('applyPreset').addEventListener('click', () => {
                    const preset = document.getElementById('preset').value;
                    vscode.postMessage({ command: 'setPreset', value: preset });
                });

                document.getElementById('addLevel').addEventListener('click', () => {
                    const name = document.getElementById('newLevelName').value;
                    if (name.trim() !== '') {
                        vscode.postMessage({ command: 'addLevel', name });
                        document.getElementById('newLevelName').value = '';
                    }
                });

                document.getElementById('addEntity').addEventListener('click', () => {
                    const name = document.getElementById('newEntityName').value;
                    if (name.trim() !== '') {
                        vscode.postMessage({ command: 'addEntity', name, parentId: selectedEntityId || undefined });
                        document.getElementById('newEntityName').value = '';
                    }
                });

                document.getElementById('removeEntity').addEventListener('click', () => {
                    if (selectedEntityId) {
                        vscode.postMessage({ command: 'removeEntity', id: selectedEntityId });
                    }
                });

                document.getElementById('newDesign').addEventListener('click', () => {
                    vscode.postMessage({ command: 'runCommand', value: 'brikstep.new' });
                });

                document.getElementById('openDesign').addEventListener('click', () => {
                    vscode.postMessage({ command: 'runCommand', value: 'brikstep.open' });
                });

                document.getElementById('saveDesign').addEventListener('click', () => {
                    vscode.postMessage({ command: 'runCommand', value: 'brikstep.save' });
                });

                document.getElementById('exportMarkdown').addEventListener('click', () => {
                    vscode.postMessage({ command: 'runCommand', value: 'brikstep.exportMarkdown' });
                });

                document.getElementById('entityName').addEventListener('change', (event) => {
                    vscode.postMessage({ command: 'updateEntity', id: selectedEntityId, changes: { name: event.target.value } });
                });

                document.getElementById('entityDescription').addEventListener('change', (event) => {
                    vscode.postMessage({ command: 'updateEntity', id: selectedEntityId, changes: { description: event.target.value } });
                });

                document.getElementById('entityVisualHints').addEventListener('change', (event) => {
                    const hints = event.target.value.split('\\n').map(line => line.trim()).filter(line => line !== '');
                    vscode.postMessage({ command: 'updateEntity', id: selectedEntityId, changes: { visualHints: hints } });
                });

                document.getElementById('entityAnimations').addEventListener('change', (event) => {
                    const animations = event.target.value.split('\\n').map(line => line.trim()).filter(line => line !== '');
                    vscode.postMessage({ command: 'updateEntity', id: selectedEntityId, changes: { animations: animations } });
                });

                document.getElementById('entitySoundEffects').addEventListener('change', (event) => {
                    const effects = event.target.value.split('\\n').map(line => line.trim()).filter(line => line !== '');
                    vscode.postMessage({ command: 'updateEntity', id: selectedEntityId, changes: { soundEffects: effects } });
                });

                document.getElementById('entityMechanics').addEventListener('change', (event) => {
                    const mechanics = {};
                    event.target.value.split('\\n').forEach(line => {
                        const [key, value] = line.split(':').map(part => part.trim());
                        mechanics[key] = isNaN(value) ? value : parseFloat(value);
                    });
                    vscode.postMessage({ command: 'updateEntity', id: selectedEntityId, changes: { mechanics } });
                });

                // Add listeners to the top-level drop zone
                const topLevelDrop = document.getElementById('topLevelDrop');
                topLevelDrop.addEventListener('dragover', (event) => {
                    event.preventDefault();
                });
                topLevelDrop.addEventListener('drop', (event) => {
                    event.preventDefault();
                    if (draggedEntityId) {
                        vscode.postMessage({ command: 'reParentEntity', id: draggedEntityId });
                        draggedEntityId = null;
                    }
                });

                // Refresh models button
                document.getElementById('refreshModels').addEventListener('click', () => {
                    vscode.postMessage({ command: 'refreshModels' });
                });
            }

            // Render levels
            function renderLevels(levels) {
                const levelsContainer = document.getElementById('levels');
                levelsContainer.innerHTML = '';
                levels.forEach((level, index) => {
                    levelsContainer.appendChild(renderLevelNode(level, [index]));
                });
            }

            // Render level node
            function renderLevelNode(node, path) {
                const li = document.createElement('li');
                li.textContent = node.name;

                const musicInput = document.createElement('input');
                musicInput.type = 'text';
                musicInput.placeholder = path.length > 1 ? 'inherits parent music' : '';
                musicInput.value = node.music || '';
                musicInput.addEventListener('change', (event) => {
                    vscode.postMessage({ command: 'setMusic', path, value: event.target.value });
                });
                li.appendChild(musicInput);

                const areaNameInput = document.createElement('input');
                areaNameInput.type = 'text';
                areaNameInput.placeholder = 'Area Name';
                li.appendChild(areaNameInput);

                const addAreaButton = document.createElement('button');
                addAreaButton.textContent = '+ Area';
                addAreaButton.addEventListener('click', () => {
                    const name = areaNameInput.value.trim();
                    if (name !== '') {
                        vscode.postMessage({ command: 'addArea', path, name });
                        areaNameInput.value = '';
                    }
                });
                li.appendChild(addAreaButton);

                const removeButton = document.createElement('button');
                removeButton.textContent = 'Remove';
                removeButton.addEventListener('click', () => {
                    vscode.postMessage({ command: 'removeLevelNode', path });
                });
                li.appendChild(removeButton);

                const ul = document.createElement('ul');
                // a level keeps its areas in 'areas', an area keeps its subareas in 'subareas'
                const children = node.areas || node.subareas || [];
                children.forEach((child, childIndex) => {
                    ul.appendChild(renderLevelNode(child, path.concat([childIndex])));
                });
                li.appendChild(ul);

                return li;
            }

            // Render entities
            function renderEntities(entities) {
                const entityTree = document.getElementById('entityTree');
                entityTree.innerHTML = '';
                entities.forEach(entity => {
                    if (!entity.parentId) {
                        entityTree.appendChild(renderEntityNode(entity, entities));
                    }
                });
            }

            // Render entity node
            function renderEntityNode(entity, all) {
                const li = document.createElement('li');
                li.textContent = entity.name;
                li.draggable = true;
                li.dataset.id = entity.id;
                if (selectedEntityId === entity.id) {
                    li.classList.add('selected');
                }

                li.addEventListener('dragstart', (event) => {
                    event.stopPropagation();
                    draggedEntityId = entity.id;
                });

                li.addEventListener('dragover', (event) => {
                    event.preventDefault();
                });

                li.addEventListener('drop', (event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    if (draggedEntityId && draggedEntityId !== entity.id) {
                        vscode.postMessage({ command: 'reParentEntity', id: draggedEntityId, newParentId: entity.id });
                    }
                });

                li.addEventListener('click', (event) => {
                    event.stopPropagation();
                    selectedEntityId = entity.id;
                    renderEntities(all);
                    renderEntityEditor();
                });

                const ul = document.createElement('ul');
                all.forEach(child => {
                    if (child.parentId === entity.id) {
                        ul.appendChild(renderEntityNode(child, all));
                    }
                });
                li.appendChild(ul);

                return li;
            }

            // Render entity editor
            function renderEntityEditor() {
                const entityEdit = document.getElementById('entityEdit');
                if (!selectedEntityId) {
                    entityEdit.style.display = 'none';
                    return;
                }

                entityEdit.style.display = 'block';
                const entity = currentDesign.entities.find(e => e.id === selectedEntityId);
                if (entity) {
                    const fields = ['entityName', 'entityDescription', 'entityVisualHints', 'entityAnimations', 'entitySoundEffects', 'entityMechanics'];
                    fields.forEach(field => {
                        const input = document.getElementById(field);
                        if (input !== document.activeElement) {
                            input.value = entity[field] || '';
                        }
                    });
                }
            }

            // Render AI operations
            function renderAi(ai) {
                const aiOperations = document.getElementById('aiOperations');
                aiOperations.innerHTML = '';

                if (ai.ollamaModels.length === 0) {
                    const note = document.createElement('div');
                    note.className = 'note';
                    note.textContent = 'No local models found at ' + ai.ollamaHost + '. Is Ollama running?';
                    aiOperations.appendChild(note);
                    return;
                }

                const ollamaModelList = document.getElementById('ollamaModelList');
                ollamaModelList.innerHTML = '';
                ai.ollamaModels.forEach(model => {
                    const option = document.createElement('option');
                    option.value = model;
                    option.textContent = model;
                    ollamaModelList.appendChild(option);
                });

                for (const operation in ai.operations) {
                    const row = document.createElement('div');
                    row.className = 'form-group';

                    const label = document.createElement('label');
                    label.textContent = ai.operationLabels[operation];
                    row.appendChild(label);

                    const providerSelect = document.createElement('select');
                    for (const provider in ai.providerLabels) {
                        const option = document.createElement('option');
                        option.value = provider;
                        option.textContent = ai.providerLabels[provider];
                        providerSelect.appendChild(option);
                    }
                    providerSelect.value = ai.operations[operation].provider;
                    providerSelect.addEventListener('change', (event) => {
                        if (event.target !== document.activeElement) {
                            vscode.postMessage({ command: 'setOperation', operation, provider: event.target.value, model: ai.operations[operation].model });
                        }
                    });
                    row.appendChild(providerSelect);

                    const modelInput = document.createElement('input');
                    modelInput.list = 'ollamaModelList';
                    modelInput.value = ai.operations[operation].model;
                    modelInput.addEventListener('change', (event) => {
                        if (event.target !== document.activeElement) {
                            vscode.postMessage({ command: 'setOperation', operation, provider: ai.operations[operation].provider, model: event.target.value });
                        }
                    });
                    row.appendChild(modelInput);

                    aiOperations.appendChild(row);
                }
            }

            // Apply state
            function applyState(message) {
                currentDesign = message.design;

                const presetSelect = document.getElementById('preset');
                presetSelect.innerHTML = '';
                message.presets.forEach(preset => {
                    const option = document.createElement('option');
                    option.value = preset;
                    option.textContent = preset;
                    presetSelect.appendChild(option);
                });

                const fields = ['name', 'pitch', 'coreLoop', 'genre', 'audience', 'tone', 'perspective', 'controls', 'engine', 'progressionAndEconomy', 'winLoseAndSaveRules', 'storyAndWorldSetting', 'scopeAndMilestones', 'multiplayerModel'];
                fields.forEach(field => {
                    const input = document.getElementById(field);
                    if (input !== document.activeElement) {
                        input.value = message.design[field] || '';
                    }
                });

                const listFields = ['designPillars', 'globalSystems'];
                listFields.forEach(field => {
                    const textarea = document.getElementById(field);
                    if (textarea !== document.activeElement) {
                        textarea.value = message.design[field].join('\\n') || '';
                    }
                });

                if (!message.design.entities.find(e => e.id === selectedEntityId)) {
                    selectedEntityId = null;
                }

                renderLevels(message.design.levels);
                renderEntities(message.design.entities);
                renderEntityEditor();

                if (message.ai) {
                    renderAi(message.ai);
                }
            }

            // Message listener for updates from the extension
            window.addEventListener('message', (event) => {
                const message = event.data;
                if (message.type === 'state') {
                    applyState(message);
                }
            });

            // Wire static inputs and send ready message
            wireStaticInputs();
            vscode.postMessage({ command: 'ready' });
        </script>
    </body>
    </html>
  `;
}

=== END src/ui/panelHtml.ts ===

=== TYPESCRIPT ERRORS IN src/ui/panelHtml.ts ===
(none reported)
=== END ERRORS ===

Task for src/ui/panelHtml.ts:
One bug in renderAi, keep everything else (still no backticks or ${ inside the script). The provider <select> and model <input> change handlers wrap postMessage in `if (event.target !== document.activeElement)`. The control the user just changed always has focus, so the message is never sent and the setting never saves. Fix:
1. Remove that condition from both change handlers so they always send setOperation.
2. Each handler must send the current values of BOTH controls in its row: provider = providerSelect.value, model = modelInput.value (not the old values from ai.operations). Create both elements before adding the listeners so each can read the other.
3. The 'do not overwrite the focused input' rule belongs in rendering instead: at the start of renderAi, if document.activeElement is inside #aiOperations, return without rebuilding (add a comment: rebuilding would throw away what the user is typing).

Change only what the task asks, plus the comments required by the house rules. Return the complete file(s).
