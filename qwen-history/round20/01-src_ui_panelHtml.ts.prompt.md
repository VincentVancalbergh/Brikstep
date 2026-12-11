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
  export interface OperationRegistry
  export const operationRegistry: OperationRegistry =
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
                    <input type="text" id="newEntityName" placeholder="New Entity Name">
                    <button id="addEntity">Add Entity</button>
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

            // Event listener for preset selection
            document.getElementById('preset').addEventListener('change', (event) => {
                vscode.postMessage({ command: 'setPreset', value: event.target.value });
            });

            // Event listener for apply preset button
            document.getElementById('applyPreset').addEventListener('click', () => {
                const preset = document.getElementById('preset').value;
                vscode.postMessage({ command: 'setPreset', value: preset });
            });

            // Event listener for text field changes
            const textFields = ['name', 'pitch', 'coreLoop', 'genre', 'audience', 'tone', 'perspective', 'controls', 'engine', 'progressionAndEconomy', 'winLoseAndSaveRules', 'storyAndWorldSetting', 'scopeAndMilestones'];
            textFields.forEach(field => {
                document.getElementById(field).addEventListener('change', (event) => {
                    vscode.postMessage({ command: 'setField', field, value: event.target.value });
                });
            });

            // Event listener for multiplayer model selection
            document.getElementById('multiplayerModel').addEventListener('change', (event) => {
                vscode.postMessage({ command: 'setField', field: 'multiplayerModel', value: event.target.value });
            });

            // Event listener for list field changes
            const listFields = ['designPillars', 'globalSystems'];
            listFields.forEach(field => {
                document.getElementById(field).addEventListener('change', (event) => {
                    vscode.postMessage({ command: 'setList', field, value: event.target.value.split('\\n') });
                });
            });

            // Event listener for add level button
            document.getElementById('addLevel').addEventListener('click', () => {
                const name = document.getElementById('newLevelName').value;
                vscode.postMessage({ command: 'addLevel', name });
            });

            // Event listener for add entity button
            document.getElementById('addEntity').addEventListener('click', () => {
                const name = document.getElementById('newEntityName').value;
                const parentId = selectedEntityId;
                vscode.postMessage({ command: 'addEntity', name, parentId });
            });

            // Event listener for remove entity button
            document.getElementById('removeEntity').addEventListener('click', () => {
                const id = selectedEntityId;
                vscode.postMessage({ command: 'removeEntity', id });
            });

            // Event listener for entity tree drag and drop
            let selectedEntityId = null;
            document.getElementById('entityTree').addEventListener('dragstart', (event) => {
                selectedEntityId = event.target.dataset.id;
            });

            document.getElementById('entityTree').addEventListener('dragover', (event) => {
                event.preventDefault();
            });

            document.getElementById('entityTree').addEventListener('drop', (event) => {
                event.preventDefault();
                const newParentId = event.target.dataset.id;
                vscode.postMessage({ command: 'reParentEntity', id: selectedEntityId, newParentId });
            });

            // Event listener for entity selection
            document.getElementById('entityTree').addEventListener('click', (event) => {
                if (event.target.tagName === 'LI') {
                    selectedEntityId = event.target.dataset.id;
                    updateEntityEditPanel();
                }
            });

            // Event listener for entity edit panel changes
            document.getElementById('entityName').addEventListener('change', (event) => {
                vscode.postMessage({ command: 'updateEntity', id: selectedEntityId, changes: { name: event.target.value } });
            });

            document.getElementById('entityDescription').addEventListener('change', (event) => {
                vscode.postMessage({ command: 'updateEntity', id: selectedEntityId, changes: { description: event.target.value } });
            });

            document.getElementById('entityVisualHints').addEventListener('change', (event) => {
                vscode.postMessage({ command: 'updateEntity', id: selectedEntityId, changes: { visualHints: event.target.value.split('\\n') } });
            });

            document.getElementById('entityAnimations').addEventListener('change', (event) => {
                vscode.postMessage({ command: 'updateEntity', id: selectedEntityId, changes: { animations: event.target.value.split('\\n') } });
            });

            document.getElementById('entitySoundEffects').addEventListener('change', (event) => {
                vscode.postMessage({ command: 'updateEntity', id: selectedEntityId, changes: { soundEffects: event.target.value.split('\\n') } });
            });

            document.getElementById('entityMechanics').addEventListener('change', (event) => {
                const mechanics = {};
                event.target.value.split('\\n').forEach(line => {
                    const [key, value] = line.split(':').map(part => part.trim());
                    mechanics[key] = isNaN(value) ? value : parseFloat(value);
                });
                vscode.postMessage({ command: 'updateEntity', id: selectedEntityId, changes: { mechanics } });
            });

            // Event listener for actions buttons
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

            // Message listener for updates from the extension
            window.addEventListener('message', (event) => {
                const message = event.data;
                if (message.type === 'state') {
                    // Update form fields with the new state
                    const { design, presets } = message;
                    updatePresets(presets);
                    updateTextFields(design);
                    updateMultiplayerModel(design);
                    updateListFields(design);
                    updateLevels(design.levels);
                    updateEntities(design.entities);
                    updateEntityEditPanel();
                }
            });

            // Function to update presets dropdown
            function updatePresets(presets) {
                const presetSelect = document.getElementById('preset');
                presetSelect.innerHTML = '';
                presets.forEach(preset => {
                    const option = document.createElement('option');
                    option.value = preset;
                    option.textContent = preset;
                    presetSelect.appendChild(option);
                });
            }

            // Function to update text fields
            function updateTextFields(design) {
                textFields.forEach(field => {
                    const input = document.getElementById(field);
                    if (input !== document.activeElement) {
                        input.value = design[field] || '';
                    }
                });
            }

            // Function to update multiplayer model
            function updateMultiplayerModel(design) {
                const input = document.getElementById('multiplayerModel');
                if (input !== document.activeElement) {
                    input.value = design.multiplayerModel || 'singleplayer';
                }
            }

            // Function to update list fields
            function updateListFields(design) {
                listFields.forEach(field => {
                    const textarea = document.getElementById(field);
                    if (textarea !== document.activeElement) {
                        textarea.value = design[field].join('\\n') || '';
                    }
                });
            }

            // Function to update levels
            function updateLevels(levels) {
                const levelsList = document.getElementById('levels');
                levelsList.innerHTML = '';
                levels.forEach((level, index) => {
                    const li = document.createElement('li');
                    li.textContent = level.name;
                    li.draggable = true;
                    li.dataset.id = index;
                    li.addEventListener('dragstart', (event) => {
                        selectedEntityId = event.target.dataset.id;
                    });
                    li.addEventListener('dragover', (event) => {
                        event.preventDefault();
                    });
                    li.addEventListener('drop', (event) => {
                        event.preventDefault();
                        const newParentId = event.target.dataset.id;
                        vscode.postMessage({ command: 'reParentEntity', id: selectedEntityId, newParentId });
                    });
                    levelsList.appendChild(li);

                    // Music input
                    const musicInput = document.createElement('input');
                    musicInput.type = 'text';
                    musicInput.placeholder = 'inherits parent music';
                    musicInput.value = level.music || '';
                    musicInput.addEventListener('change', (event) => {
                        vscode.postMessage({ command: 'setMusic', path: [index], value: event.target.value });
                    });
                    li.appendChild(musicInput);

                    // Add Area button
                    const addAreaButton = document.createElement('button');
                    addAreaButton.textContent = '+ Area';
                    addAreaButton.addEventListener('click', () => {
                        const areaName = prompt('Enter area name');
                        if (areaName) {
                            vscode.postMessage({ command: 'addArea', path: [index], name: areaName });
                        }
                    });
                    li.appendChild(addAreaButton);

                    // Remove button
                    const removeButton = document.createElement('button');
                    removeButton.textContent = 'Remove';
                    removeButton.addEventListener('click', () => {
                        vscode.postMessage({ command: 'removeLevelNode', path: [index] });
                    });
                    li.appendChild(removeButton);

                    // Areas
                    if (level.areas) {
                        level.areas.forEach((area, areaIndex) => {
                            const areaLi = document.createElement('li');
                            areaLi.textContent = area.name;
                            areaLi.draggable = true;
                            areaLi.dataset.id = `${index}-${areaIndex}`;
                            areaLi.addEventListener('dragstart', (event) => {
                                selectedEntityId = event.target.dataset.id;
                            });
                            areaLi.addEventListener('dragover', (event) => {
                                event.preventDefault();
                            });
                            areaLi.addEventListener('drop', (event) => {
                                event.preventDefault();
                                const newParentId = event.target.dataset.id;
                                vscode.postMessage({ command: 'reParentEntity', id: selectedEntityId, newParentId });
                            });
                            li.appendChild(areaLi);

                            // Music input
                            const areaMusicInput = document.createElement('input');
                            areaMusicInput.type = 'text';
                            areaMusicInput.placeholder = 'inherits parent music';
                            areaMusicInput.value = area.music || '';
                            areaMusicInput.addEventListener('change', (event) => {
                                vscode.postMessage({ command: 'setMusic', path: [index, areaIndex], value: event.target.value });
                            });
                            areaLi.appendChild(areaMusicInput);

                            // Remove button
                            const areaRemoveButton = document.createElement('button');
                            areaRemoveButton.textContent = 'Remove';
                            areaRemoveButton.addEventListener('click', () => {
                                vscode.postMessage({ command: 'removeLevelNode', path: [index, areaIndex] });
                            });
                            areaLi.appendChild(areaRemoveButton);
                        });
                    }
                });
            }

            // Function to update entities
            function updateEntities(entities) {
                const entityTree = document.getElementById('entityTree');
                entityTree.innerHTML = '';
                entities.forEach(entity => {
                    const li = document.createElement('li');
                    li.textContent = entity.name;
                    li.draggable = true;
                    li.dataset.id = entity.id;
                    li.addEventListener('dragstart', (event) => {
                        selectedEntityId = event.target.dataset.id;
                    });
                    li.addEventListener('dragover', (event) => {
                        event.preventDefault();
                    });
                    li.addEventListener('drop', (event) => {
                        event.preventDefault();
                        const newParentId = event.target.dataset.id;
                        vscode.postMessage({ command: 'reParentEntity', id: selectedEntityId, newParentId });
                    });
                    entityTree.appendChild(li);

                    if (entity.children) {
                        entity.children.forEach(child => {
                            const childLi = document.createElement('li');
                            childLi.textContent = child.name;
                            childLi.draggable = true;
                            childLi.dataset.id = child.id;
                            childLi.addEventListener('dragstart', (event) => {
                                selectedEntityId = event.target.dataset.id;
                            });
                            childLi.addEventListener('dragover', (event) => {
                                event.preventDefault();
                            });
                            childLi.addEventListener('drop', (event) => {
                                event.preventDefault();
                                const newParentId = event.target.dataset.id;
                                vscode.postMessage({ command: 'reParentEntity', id: selectedEntityId, newParentId });
                            });
                            li.appendChild(childLi);
                        });
                    }
                });
            }

            // Function to update entity edit panel
            function updateEntityEditPanel() {
                if (selectedEntityId) {
                    const entity = entities.find(e => e.id === selectedEntityId);
                    if (entity) {
                        document.getElementById('entityName').value = entity.name;
                        document.getElementById('entityDescription').value = entity.description || '';
                        document.getElementById('entityVisualHints').value = entity.visualHints.join('\\n') || '';
                        document.getElementById('entityAnimations').value = entity.animations.join('\\n') || '';
                        document.getElementById('entitySoundEffects').value = entity.soundEffects.join('\\n') || '';
                        document.getElementById('entityMechanics').value = Object.entries(entity.mechanics).map(([key, value]) => `${key}: ${value}`).join('\\n') || '';
                    }
                }
            }

            // Send ready message to the extension
            vscode.postMessage({ command: 'ready' });
        </script>
    </body>
    </html>
  `;
}

=== END src/ui/panelHtml.ts ===

=== TYPESCRIPT ERRORS IN src/ui/panelHtml.ts ===
src/ui/panelHtml.ts(467,50): error TS1005: ';' expected.
src/ui/panelHtml.ts(467,60): error TS1005: ';' expected.
src/ui/panelHtml.ts(558,132): error TS1005: ';' expected.
src/ui/panelHtml.ts(558,138): error TS1128: Declaration or statement expected.
src/ui/panelHtml.ts(558,140): error TS1434: Unexpected keyword or identifier.
=== END ERRORS ===

Task for src/ui/panelHtml.ts:
Rewrite the <script> part of the webview (keep the HTML, CSS, element ids, CSP meta tag and panelHtml signature). Problems to fix: (a) the file does not compile because the script uses backticks and ${...} inside the outer TypeScript template string; (b) subareas and entity grandchildren are never rendered; (c) levels and areas wrongly carry entity drag-and-drop handlers; (d) changing the preset dropdown immediately replaces the whole design; (e) list fields are sent as arrays but the extension expects one string.

Rules for the script:
- NO backticks and NO ${ anywhere inside the <script>. Build strings with + concatenation and use '\\n' for newlines in the source. Add a comment at the top of the script explaining why: the whole page is itself a TypeScript template string, so a backtick would end it.
- Use document.createElement / textContent to build elements (never innerHTML with user data), so names containing < or > are shown safely; say so in a comment.

Structure (one function each, each with a short comment):
1. State: `let currentDesign = null; let selectedEntityId = null; let draggedEntityId = null;` declared at the top.
2. wireStaticInputs(): text fields and multiplayerModel send { command: 'setField', field, value } on 'change'; designPillars and globalSystems send { command: 'setList', field, value: textarea.value } (the raw string; the extension splits lines); the preset <select> sends NOTHING on change, only the 'applyPreset' button sends { command: 'setPreset', value }; addLevel button sends { command: 'addLevel', name } and clears the input (ignore empty names); addEntity sends { command: 'addEntity', name, parentId: selectedEntityId || undefined } (ignore empty names); removeEntity sends { command: 'removeEntity', id: selectedEntityId } only when one is selected; the four action buttons send { command: 'runCommand', value: 'brikstep.new' | 'brikstep.open' | 'brikstep.save' | 'brikstep.exportMarkdown' }; the entity editor fields send { command: 'updateEntity', id: selectedEntityId, changes } on 'change', where visual hints, animations and sound effects become arrays of non-empty trimmed lines and mechanics becomes an object parsed from 'key: value' lines (numbers parsed with Number when the value is numeric).
3. A drop zone: add `<div id="topLevelDrop" class="drop-zone">Drop an entity here to move it to the top level</div>` right after the entity tree in the HTML; on drop it sends { command: 'reParentEntity', id: draggedEntityId } with no newParentId.
4. renderLevels(levels): clear the 'levels' container and append renderLevelNode(level, [i]) for each level.
5. renderLevelNode(node, path): returns an <li> with the node name, a music input (placeholder 'inherits parent music' when path.length > 1) sending { command: 'setMusic', path, value } on change, a small name input plus '+ Area' button sending { command: 'addArea', path, name }, a 'Remove' button sending { command: 'removeLevelNode', path }, and a nested <ul> containing renderLevelNode(child, path.concat([j])) for each child, where children are node.areas for a level and node.subareas for an area. NO drag handlers on levels or areas.
6. renderEntities(entities): clear 'entityTree' and append renderEntityNode(e, entities) for each entity without a parentId.
7. renderEntityNode(entity, all): an <li draggable="true"> showing the name (add class 'selected' when it is the selected entity). dragstart: event.stopPropagation(); draggedEntityId = entity.id. dragover: event.preventDefault(). drop: event.preventDefault(); event.stopPropagation(); if draggedEntityId and draggedEntityId !== entity.id, send { command: 'reParentEntity', id: draggedEntityId, newParentId: entity.id }. click: event.stopPropagation(); selectedEntityId = entity.id; re-render. Then a nested <ul> with renderEntityNode(child, all) for every entity whose parentId is entity.id (this makes the tree any depth).
8. renderEntityEditor(): hide 'entityEdit' when nothing is selected; otherwise show it and fill the fields from the selected entity, skipping the element that has focus.
9. applyState(design, presets): store currentDesign; fill the preset <select> options from presets while keeping the current choice; fill each field unless it is document.activeElement (lists joined with newlines); clear selectedEntityId if that entity no longer exists; then renderLevels, renderEntities and renderEntityEditor.
10. window 'message' listener: when event.data.type === 'state', call applyState(event.data.design, event.data.presets).
11. At the end: wireStaticInputs(); vscode.postMessage({ command: 'ready' }).
Add CSS for .selected (background: var(--vscode-list-activeSelectionBackground); color: var(--vscode-list-activeSelectionForeground)) and .drop-zone (dashed border using var(--vscode-input-border), padding, margin).

Change only what the task asks, plus the comments required by the house rules. Return the complete file(s).
