/**
 * The Game Design form, running inside the Game Design editor tab.
 *
 * How it works:
 *   - The form is built once, from the shared field list (src/model/fields.ts).
 *   - Every time the design document changes, the extension sends the whole document ('state').
 *     The form then only updates values; a field the user is typing in is left alone.
 *   - When the user edits a field, the change is sent to the extension, which writes it into the
 *     Markdown file. The file stays the single source of truth.
 *   - The level and entity trees work the same way (src/webview/treeView.ts); each has a detail card
 *     on its right for the selected item, redrawn on each state except while the user types in it.
 */

import { connect, h, setValue, debounce, linesToList, statusLine } from './common';
import { GDD_SECTIONS, SimpleField, getField } from '../model/fields';
import { VISUAL_TYPES } from '../model/designDocument';
import type { DesignDocument } from '../model/designDocument';
import type { GameDesignToWebview, GameDesignFromWebview, AiState, EntityChanges, LevelChanges } from '../shared/messages';
import { TreeView } from './treeView';

const send = connect<GameDesignToWebview, GameDesignFromWebview>(onMessage);
const app = document.getElementById('app')!;

/** The last document received from the extension. */
let design: DesignDocument | undefined;

// ---------------------------------------------------------------------------------------------
// Building the page (once)
// ---------------------------------------------------------------------------------------------

const status = statusLine();
const nameInput = h('input', { attrs: { type: 'text', placeholder: 'Working title of the game', 'aria-label': 'Name' } });
nameInput.addEventListener('input', debounce(() => send({ type: 'setName', value: nameInput.value }), 500));

const presetSelect = h('select', { class: 'inline', attrs: { 'aria-label': 'Preset' } });
const parseErrorBox = h('div', { class: 'status error' });
const form = h('div');

const header = h('div', {},
  h('h1', { text: 'Game Design' }),
  h('label', { class: 'field', text: 'Name' }), nameInput,
  h('div', { class: 'toolbar' },
    presetSelect,
    h('button', { class: 'secondary', text: 'Apply preset', title: 'Fill every field with typical values for this kind of game',
      on: { click: () => send({ type: 'applyPreset', name: presetSelect.value }) } }),
    h('button', { class: 'secondary', text: 'Import…', title: 'Let the AI convert an existing design document into this format',
      on: { click: () => send({ type: 'importDocument' }) } }),
    h('span', { class: 'spacer' }),
    h('button', { class: 'secondary', text: 'Open as text', title: 'Edit the Markdown file directly',
      on: { click: () => send({ type: 'openAsText' }) } }),
    h('button', { text: 'Concept art →', title: 'Open the concept art workflow for the entities',
      on: { click: () => send({ type: 'openWorkflow', id: 'conceptArt' }) } }),
  ),
  status.el,
);

/** The inputs of the simple fields, by key, so their values can be updated later. */
const fieldInputs = new Map<string, HTMLInputElement | HTMLTextAreaElement>();

/** Creates the label, hint and input for one simple field. */
function fieldBlock(field: SimpleField, showLabel: boolean): HTMLElement {
  let input: HTMLInputElement | HTMLTextAreaElement;
  const extras: HTMLElement[] = [];
  if (field.kind === 'list') {
    input = h('textarea', { attrs: { rows: '3', placeholder: 'One item per line' } });
  } else if (field.suggestions) {
    // A text box with a drop-down of suggestions (a <datalist>); any other text is allowed too.
    const listId = `suggest-${field.key.replace('.', '-')}`;
    input = h('input', { attrs: { type: 'text', list: listId } });
    extras.push(h('datalist', { attrs: { id: listId } }, ...field.suggestions.map(s => h('option', { attrs: { value: s } }))));
  } else {
    input = h('textarea', { attrs: { rows: '2' } });
  }
  input.setAttribute('aria-label', field.label);
  input.addEventListener('input', debounce(() => {
    send({ type: 'setField', key: field.key, value: field.kind === 'list' ? linesToList(input.value) : input.value });
  }, 500));
  fieldInputs.set(field.key, input);
  return h('div', {},
    showLabel ? h('label', { class: 'field', text: field.label }) : null,
    h('div', { class: 'hint', text: field.hint }),
    input, ...extras);
}

// Containers for the parts that are redrawn on every state.
const levelTree = new TreeView('levels', 'No levels yet.', message => send(message), () => { if (design) { updateLevelEditor(design); } });
const entityTree = new TreeView('entities', 'No entities yet.', message => send(message), () => { if (design) { updateEntityEditor(design); } });
const levelEditor = h('div', { class: 'editor-box' });
const entityEditor = h('div', { class: 'editor-box' });
const aiRows = h('div');
const aiNote = h('div', { class: 'hint' });
const aiSavedIn = h('div', { class: 'hint' });
const imageRows = h('div');
const imageNote = h('div', { class: 'hint' });
const startComfyButton = h('button', { class: 'link', text: 'Start ComfyUI', on: { click: () => send({ type: 'startComfyUi' }) } });
// A disabled button does not show its tooltip in every browser, so the tooltip sits on a wrapper.
const startComfyWrapper = h('span', {}, startComfyButton);

for (const section of GDD_SECTIONS) {
  form.append(h('h2', { text: section.heading }));
  if (section.field) {
    form.append(fieldBlock(section.field, false));
  }
  if (section.subfields) {
    form.append(h('div', { class: 'columns' }, ...section.subfields.map(f => fieldBlock(f, true))));
  }
  if (section.tree === 'levels') {
    form.append(h('div', { class: 'hint', text: 'Levels, and the places inside them, as deep as the game needs: for example world, continent, country, city, street, house, floor, room. A place inherits the music and properties of the places it is in. Drag to reorder: drop on the top or bottom of a row to place it before or after, in the middle to put it inside.' }));
    form.append(h('div', { class: 'split' },
      h('div', {}, levelTree.el, addRow('New level name', name => { levelTree.expectNewItem(); send({ type: 'addLevel', name }); })),
      levelEditor));
  }
  if (section.tree === 'entities') {
    form.append(h('div', { class: 'hint', text: 'Every character, enemy, item and object. An entity inside another one inherits its mechanics. Drag to reorder: drop on the top or bottom of a row to place it before or after, in the middle to put it inside.' }));
    form.append(h('div', { class: 'split' },
      h('div', {}, entityTree.el, addRow('New entity name', name => { entityTree.expectNewItem(); send({ type: 'addEntity', name }); })),
      entityEditor));
  }
}

form.append(
  h('h2', { text: 'AI models' }),
  h('div', { class: 'hint', text: 'Choose which model runs each AI operation and where it runs.' }),
  aiSavedIn,
  h('h3', { text: 'Text models' }),
  h('div', { class: 'hint', text: 'Operations that write text run in Ollama or a hosted provider.' }),
  aiRows, aiNote,
  h('div', { class: 'toolbar' },
    h('button', { class: 'link', text: 'Open Ollama', title: "Start Ollama's app, where you can download more models",
      on: { click: () => send({ type: 'openOllama' }) } }),
    h('button', { class: 'link', text: 'Browse models', title: "Open Ollama's model library website",
      on: { click: () => send({ type: 'browseOllamaModels' }) } })),
  h('h3', { text: 'Image models' }),
  h('div', { class: 'hint', text: 'Steps that create images and 3D models run in ComfyUI, with the workflow that comes with Brikstep or one you made in ComfyUI.' }),
  imageRows, imageNote,
  h('div', { class: 'toolbar' },
    startComfyWrapper,
    h('button', { class: 'link', text: 'Open ComfyUI', title: "Open ComfyUI's web page in the browser",
      on: { click: () => send({ type: 'openComfyUi' }) } })),
  h('div', { class: 'toolbar' },
    h('button', { class: 'secondary', text: 'Refresh models', title: 'Read the lists of installed models from Ollama and ComfyUI again, and check again which Claude models your plan includes',
      on: { click: () => send({ type: 'refreshModels' }) } })),
  h('div', { class: 'hint', text: 'Downloaded a model in Ollama, or added one to ComfyUI (restart ComfyUI after adding files)? Press Refresh models to see it in the lists.' }),
);

const errorPanel = h('div', {},
  parseErrorBox,
  h('p', { text: 'The design document cannot be shown as a form until the problem is fixed. Nothing has been changed.' }),
  h('button', { text: 'Open as text', on: { click: () => send({ type: 'openAsText' }) } }),
);
errorPanel.hidden = true;

app.append(h('main', { class: 'page' }, header, errorPanel, form));
send({ type: 'ready' });

/** A text box with an Add button; Enter also adds. */
function addRow(placeholder: string, add: (name: string) => void): HTMLElement {
  const input = h('input', { class: 'inline', attrs: { type: 'text', placeholder } });
  const submit = () => { add(input.value); input.value = ''; };
  input.addEventListener('keydown', e => { if (e.key === 'Enter') { submit(); } });
  return h('div', { class: 'toolbar' }, input, h('button', { class: 'secondary', text: 'Add', on: { click: submit } }));
}

// ---------------------------------------------------------------------------------------------
// Updating the page (on every message)
// ---------------------------------------------------------------------------------------------

function onMessage(message: GameDesignToWebview): void {
  switch (message.type) {
    case 'state':
      design = message.design;
      errorPanel.hidden = true;
      form.hidden = false;
      applyState(message.design, message.presets, message.ai);
      break;
    case 'parseError':
      parseErrorBox.textContent = message.message;
      errorPanel.hidden = false;
      form.hidden = true;
      break;
    case 'status':
      status.show(message.status);
      break;
  }
}

function applyState(doc: DesignDocument, presets: string[], ai: AiState): void {
  lastPresets = presets;
  lastAi = ai;
  setValue(nameInput, doc.name);
  if (presetSelect.options.length !== presets.length) {
    presetSelect.replaceChildren(...presets.map(p => h('option', { text: p, attrs: { value: p } })));
  }
  for (const [key, input] of fieldInputs) {
    const value = getField(doc, key as SimpleField['key']);
    setValue(input, Array.isArray(value) ? value.join('\n') : value);
  }
  levelTree.render(doc.levels.map(l => ({ id: l.id, name: l.name, parentId: l.parentId, note: l.kind })));
  entityTree.render(doc.entities.map(e => ({ id: e.id, name: e.name, parentId: e.parentId, note: e.visualType })));
  updateLevelEditor(doc);
  updateEntityEditor(doc);
  redrawUnlessEditing(aiRows, () => renderAi(ai));
}

/**
 * Redraws a part of the page, unless the user is typing inside it; then it waits until the user
 * leaves that part (the 'focusout' event) and redraws with the latest document.
 */
function redrawUnlessEditing(container: HTMLElement, redraw: () => void): void {
  if (container.contains(document.activeElement)) {
    // setTimeout waits until the focus has really moved before checking again.
    container.addEventListener('focusout', () => setTimeout(applyStateLater, 0), { once: true });
    return;
  }
  redraw();
}

/** The presets and AI state of the last 'state' message, so applyStateLater can redraw with them. */
let lastPresets: string[] = [];
let lastAi: AiState | undefined;

/** Re-applies the last document, used after the user leaves a part they were editing. */
function applyStateLater(): void {
  if (design && lastAi) { applyState(design, lastPresets, lastAi); }
}

// ----- Detail cards -----

/** "Name: value" lines -> { Name: value }. Numbers become numbers, like in the Markdown file. */
function parsePairs(text: string): { [key: string]: string | number } {
  const result: { [key: string]: string | number } = {};
  for (const line of linesToList(text)) {
    const colon = line.indexOf(':');
    if (colon <= 0) { continue; }
    const value = line.slice(colon + 1).trim();
    result[line.slice(0, colon).trim()] = /^-?\d+(\.\d+)?$/.test(value) ? Number(value) : value;
  }
  return result;
}

function pairsToText(pairs: { [key: string]: string | number } | undefined): string {
  return Object.entries(pairs ?? {}).map(([k, v]) => `${k}: ${v}`).join('\n');
}

/** The chain of items from the top of a tree down to `id` (without `id` itself). */
function ancestors<T extends { id: string; parentId?: string }>(items: T[], id: string): T[] {
  const chain: T[] = [];
  const seen = new Set([id]);
  for (let p = items.find(i => i.id === items.find(x => x.id === id)?.parentId); p && !seen.has(p.id); p = items.find(i => i.id === p!.parentId)) {
    chain.unshift(p);
    seen.add(p.id);
  }
  return chain;
}

/** "HP: 100 (from Enemy), speed: 3 (from Monster)": what an item gets from the items it is in, unless it sets it itself. */
function inheritedText<T extends { id: string; name: string; parentId?: string }>(items: T[], id: string, own: object, pairsOf: (item: T) => object | undefined): string {
  const inherited = new Map<string, string>();
  for (const parent of ancestors(items, id)) {
    for (const [k, v] of Object.entries(pairsOf(parent) ?? {})) { inherited.set(k, `${k}: ${v} (from ${parent.name})`); }
  }
  for (const k of Object.keys(own)) { inherited.delete(k); }
  return [...inherited.values()].join(', ');
}

/** Sends a change after the user stops typing (or at once, for a dropdown). */
function onEdit(input: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, sendChange: () => void): void {
  input.addEventListener(input instanceof HTMLSelectElement ? 'change' : 'input', input instanceof HTMLSelectElement ? sendChange : debounce(sendChange, 500));
}

// ----- Level card -----

/** Suggestions for the kind of a level; any other word works too. */
const LEVEL_KINDS = ['World', 'Continent', 'Country', 'Province', 'Region', 'City', 'Neighbourhood', 'Street', 'House', 'Floor', 'Room', 'Level', 'Area', 'Zone', 'Chapter', 'Dungeon'];

const levelName = h('input', { attrs: { type: 'text', 'aria-label': 'Level name' } });
const levelKind = h('input', { attrs: { type: 'text', list: 'level-kinds', placeholder: 'For example City or Room', 'aria-label': 'Kind' } });
const levelMusic = h('input', { attrs: { type: 'text', 'aria-label': 'Music' } });
const levelDescription = h('textarea', { attrs: { rows: '3', 'aria-label': 'Description' } });
const levelProperties = h('textarea', { attrs: { rows: '3', placeholder: 'One per line, as name: value (for example Climate: cold)', 'aria-label': 'Properties' } });
const levelInheritedProperties = h('div', { class: 'hint' });
const levelInfo = h('div', { class: 'hint' });
const levelMoves = h('div');
const levelFields = h('div', {},
  h('label', { class: 'field', text: 'Name' }), levelName,
  h('label', { class: 'field', text: 'Kind' }), levelKind,
  h('datalist', { attrs: { id: 'level-kinds' } }, ...LEVEL_KINDS.map(k => h('option', { attrs: { value: k } }))),
  h('label', { class: 'field', text: 'Music' }), levelMusic,
  h('label', { class: 'field', text: 'Description' }), levelDescription,
  h('label', { class: 'field', text: 'Properties' }), levelProperties, levelInheritedProperties,
  levelInfo,
  levelMoves,
  h('div', { class: 'toolbar' },
    h('button', { class: 'secondary', text: '+ Add inside', title: 'Add a new place inside this one',
      on: { click: () => { if (levelTree.selectedId) { levelTree.expectNewItem(); send({ type: 'addLevel', name: '', parentId: levelTree.selectedId }); } } } }),
    h('button', { class: 'secondary', text: 'Remove level', on: { click: () => { if (levelTree.selectedId) { send({ type: 'removeLevel', id: levelTree.selectedId }); } } } })),
);
const noLevel = h('div', { class: 'hint', text: 'Select a level in the tree to edit it.' });
levelEditor.append(noLevel, levelFields);

function levelChange(input: HTMLInputElement | HTMLTextAreaElement, changes: () => LevelChanges): void {
  onEdit(input, () => { if (levelTree.selectedId) { send({ type: 'updateLevel', id: levelTree.selectedId, changes: changes() }); } });
}
levelChange(levelName, () => ({ name: levelName.value }));
levelChange(levelKind, () => ({ kind: levelKind.value }));
levelChange(levelMusic, () => ({ music: levelMusic.value }));
levelChange(levelDescription, () => ({ description: levelDescription.value }));
levelChange(levelProperties, () => ({ properties: parsePairs(levelProperties.value) }));

function updateLevelEditor(doc: DesignDocument): void {
  const level = doc.levels.find(l => l.id === levelTree.selectedId);
  noLevel.hidden = !!level;
  levelFields.hidden = !level;
  if (!level) { return; }
  setValue(levelName, level.name);
  setValue(levelKind, level.kind ?? '');
  setValue(levelMusic, level.music ?? '');
  setValue(levelDescription, level.description ?? '');
  setValue(levelProperties, pairsToText(level.properties));
  const parents = ancestors(doc.levels, level.id);
  // Music is inherited: without its own, a place plays the music of the nearest place around it that has some.
  const inheritedMusic = [...parents].reverse().find(p => p.music);
  levelMusic.placeholder = inheritedMusic ? `Inherits "${inheritedMusic.music}" from ${inheritedMusic.name}` : 'Music description';
  const inherited = inheritedText(doc.levels, level.id, level.properties ?? {}, l => l.properties);
  levelInheritedProperties.textContent = inherited ? `Inherited: ${inherited}` : '';
  levelInfo.textContent = [`ID: ${level.id}`, parents.length > 0 ? `Inside ${parents.map(p => p.name).join(' / ')}` : 'Top level'].join(' · ');
  levelMoves.replaceChildren(levelTree.moveButtons());
}

// ----- Entity card -----

// The entity editor's inputs are created once and reused for whichever entity is selected.
const entityName = h('input', { attrs: { type: 'text', 'aria-label': 'Entity name' } });
const entityVisualType = h('select', { attrs: { 'aria-label': 'Visual type' } },
  h('option', { text: '(not chosen)', attrs: { value: '' } }), ...VISUAL_TYPES.map(v => h('option', { text: v, attrs: { value: v } })));
const entityDescription = h('textarea', { attrs: { rows: '3', 'aria-label': 'Description' } });
const entityVisualHints = h('textarea', { attrs: { rows: '2', placeholder: 'One per line', 'aria-label': 'Visual hints' } });
const entityAnimations = h('textarea', { attrs: { rows: '2', placeholder: 'One per line', 'aria-label': 'Animations' } });
const entitySoundEffects = h('textarea', { attrs: { rows: '2', placeholder: 'One per line', 'aria-label': 'Sound effects' } });
const entityMechanics = h('textarea', { attrs: { rows: '3', placeholder: 'One per line, as name: value (for example HP: 100)', 'aria-label': 'Mechanics' } });
const entityInfo = h('div', { class: 'hint' });
const entityInheritedMechanics = h('div', { class: 'hint' });
const entityMoves = h('div');
const entityFields = h('div', {},
  h('label', { class: 'field', text: 'Name' }), entityName,
  h('label', { class: 'field', text: 'Visual type' }), entityVisualType,
  h('div', { class: 'hint', text: 'Decides which asset pipeline applies to this entity.' }),
  h('label', { class: 'field', text: 'Description' }), entityDescription,
  h('label', { class: 'field', text: 'Visual hints' }), entityVisualHints,
  h('label', { class: 'field', text: 'Animations' }), entityAnimations,
  h('label', { class: 'field', text: 'Sound effects' }), entitySoundEffects,
  h('label', { class: 'field', text: 'Mechanics' }), entityMechanics, entityInheritedMechanics,
  entityInfo,
  entityMoves,
  h('div', { class: 'toolbar' },
    h('button', { class: 'secondary', text: '+ Add inside', title: 'Add a new entity inside this one; it inherits this entity\'s mechanics',
      on: { click: () => { if (entityTree.selectedId) { entityTree.expectNewItem(); send({ type: 'addEntity', name: '', parentId: entityTree.selectedId }); } } } }),
    h('button', { class: 'secondary', text: 'Remove entity', on: { click: () => { if (entityTree.selectedId) { send({ type: 'removeEntity', id: entityTree.selectedId }); } } } })),
);
const noEntity = h('div', { class: 'hint', text: 'Select an entity in the tree to edit it.' });
entityEditor.append(noEntity, entityFields);

/** Sends a change of the selected entity, after the user stops typing. */
function entityChange(input: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, changes: () => EntityChanges): void {
  onEdit(input, () => { if (entityTree.selectedId) { send({ type: 'updateEntity', id: entityTree.selectedId, changes: changes() }); } });
}
entityChange(entityName, () => ({ name: entityName.value }));
entityChange(entityVisualType, () => ({ visualType: entityVisualType.value as EntityChanges['visualType'] }));
entityChange(entityDescription, () => ({ description: entityDescription.value }));
entityChange(entityVisualHints, () => ({ visualHints: linesToList(entityVisualHints.value) }));
entityChange(entityAnimations, () => ({ animations: linesToList(entityAnimations.value) }));
entityChange(entitySoundEffects, () => ({ soundEffects: linesToList(entitySoundEffects.value) }));
entityChange(entityMechanics, () => ({ mechanics: parsePairs(entityMechanics.value) }));

function updateEntityEditor(doc: DesignDocument): void {
  const entity = doc.entities.find(e => e.id === entityTree.selectedId);
  noEntity.hidden = !!entity;
  entityFields.hidden = !entity;
  if (!entity) { return; }
  setValue(entityName, entity.name);
  setValue(entityVisualType, entity.visualType ?? '');
  setValue(entityDescription, entity.description);
  setValue(entityVisualHints, entity.visualHints.join('\n'));
  setValue(entityAnimations, entity.animations.join('\n'));
  setValue(entitySoundEffects, entity.soundEffects.join('\n'));
  setValue(entityMechanics, pairsToText(entity.mechanics));
  const inherited = inheritedText(doc.entities, entity.id, entity.mechanics, e => e.mechanics);
  entityInheritedMechanics.textContent = inherited ? `Inherited: ${inherited}` : '';
  const parents = ancestors(doc.entities, entity.id);
  const art = entity.conceptArt;
  entityInfo.textContent = [
    `ID: ${entity.id}`,
    parents.length > 0 ? `Inside ${parents.map(p => p.name).join(' / ')}` : 'Top level',
    art ? `Concept art: ${art.prompts.length} prompts, ${art.conceptImages.length} images, ${art.tPoses.length} T-poses` : '',
  ].filter(Boolean).join(' · ');
  entityMoves.replaceChildren(entityTree.moveButtons());
}

// ----- AI models -----

interface Choice { value: string; label: string; disabled?: boolean; title?: string }

/**
 * A dropdown of choices. The current value is always in it, even when it is not among the choices
 * (then marked with `missingNote`), so the screen never shows something other than the setting.
 */
function choiceList(choices: Choice[], current: string, missingNote: string): HTMLSelectElement {
  const all = choices.some(c => c.value === current) ? choices : [{ value: current, label: `${current} (${missingNote})` }, ...choices];
  const select = h('select', { attrs: { 'aria-label': 'Model' } },
    ...all.map(c => h('option', { text: c.label, attrs: { value: c.value, ...(c.disabled ? { disabled: '' } : {}), ...(c.title ? { title: c.title } : {}) } })));
  select.value = current;
  return select;
}

/** The model control of a text operation: a dropdown for Ollama and Claude Code, a text field for the others. */
function modelPicker(ai: AiState, provider: string, current: string): HTMLSelectElement | HTMLInputElement {
  if (provider === 'ollama') {
    return choiceList(ai.ollamaModels.map(m => ({ value: m, label: m })), current, 'not installed in Ollama');
  }
  if (provider === 'claude-code') {
    // Models the account may not use are shown greyed out, with Claude Code's reason as the tooltip.
    return choiceList(ai.claudeModels.map(m => ({
      value: m.alias,
      label: `${m.alias}${m.fullName ? ` (${m.fullName})` : ''}${m.available === false ? ' – not in your plan' : ''}`,
      disabled: m.available === false,
      title: m.reason ?? (m.available === undefined ? 'Not checked yet: press Refresh models' : undefined),
    })), current, 'unknown model');
  }
  return h('input', { attrs: { type: 'text', value: current, 'aria-label': 'Model' } });
}

function renderAi(ai: AiState): void {
  aiRows.replaceChildren(
    ...Object.keys(ai.operations).map(operation => {
      const provider = h('select', { attrs: { 'aria-label': 'Provider' } },
        ...Object.entries(ai.providerLabels).map(([value, label]) => h('option', { text: label, attrs: { value } })));
      provider.value = ai.operations[operation].provider;
      const model = modelPicker(ai, provider.value, ai.operations[operation].model);
      // Both controls send the current values of both, so the setting always matches what is on screen.
      const save = () => send({ type: 'setOperation', operation, provider: provider.value, model: model.value });
      provider.addEventListener('change', () => {
        // A model name of one provider means nothing to another, so switch to a sensible one.
        const fallback = provider.value === 'claude-code' ? (ai.claudeModels.find(m => m.available !== false)?.alias ?? 'sonnet')
          : provider.value === 'ollama' ? (ai.ollamaModels[0] ?? 'qwen2.5-coder:14b') : model.value;
        send({ type: 'setOperation', operation, provider: provider.value, model: fallback });
      });
      model.addEventListener('change', save);
      return h('div', { class: 'ai-row' }, h('span', { text: ai.operationLabels[operation] ?? operation }), provider, model);
    }),
  );
  imageRows.replaceChildren(...Object.keys(ai.imageOperations).map(operation => {
    // ComfyUI is the only place image steps can run, so the provider is shown but cannot be changed.
    const provider = h('select', { attrs: { 'aria-label': 'Provider', disabled: '' } },
      ...Object.entries(ai.imageProviderLabels).map(([value, label]) => h('option', { text: label, attrs: { value } })));
    const label = h('span', { text: ai.imageOperationLabels[operation] ?? operation });
    const info = ai.imageWorkflows[operation] ?? { builtIn: true };
    const link = (text: string, title: string, message: GameDesignFromWebview) =>
      h('button', { class: 'link', text, title, on: { click: () => send(message) } });
    const chooseLink = link(info.path ? 'Choose another workflow…' : 'Use a custom workflow…',
      'Choose a workflow you made in ComfyUI and saved with Workflow > Export (API). Brikstep fills in its marked inputs before each run.',
      { type: 'chooseImageWorkflow', operation });

    if (info.path || !info.builtIn) {
      // A custom workflow chooses its own models, so there is no model dropdown.
      const name = h('span', { class: 'workflow-name', text: info.path ? `Custom workflow: ${info.path}` : 'No workflow chosen' });
      const hint = info.problem ? h('div', { class: 'hint error-text', text: info.problem })
        : !info.path ? h('div', { class: 'hint error-text', text: 'Brikstep has no built-in workflow for this step: make one in ComfyUI, export it with Workflow > Export (API), and choose it here.' })
        : h('div', { class: 'hint', text: 'Its models are the ones chosen inside the workflow.' });
      return h('div', {},
        h('div', { class: 'ai-row' }, label, provider, name),
        hint,
        h('div', { class: 'hint' }, chooseLink, ' ',
          info.path && info.builtIn ? link('Use the built-in workflow', 'Go back to the workflow that comes with Brikstep', { type: 'useBuiltInWorkflow', operation }) : null));
    }

    const installed = ai.imageModels[operation] ?? [];
    const chosen = ai.imageOperations[operation].model;
    const model = choiceList(installed.map(file => ({ value: file, label: file })), chosen, ai.comfyReachable ? 'not installed in ComfyUI' : 'ComfyUI not reachable');
    model.addEventListener('change', () => { send({ type: 'setImageOperation', operation, model: model.value }); });
    const missing = ai.comfyReachable && !installed.includes(chosen);
    return h('div', {},
      h('div', { class: 'ai-row' }, label, provider, model),
      h('div', { class: missing ? 'hint error-text' : 'hint' },
        missing ? `Not installed in ComfyUI. Needs ${ai.imageModelHints[operation]}.` : `Needs ${ai.imageModelHints[operation]}.`,
        ' ',
        link('Open folder', 'Open the folder where ComfyUI looks for this model; add new model files there', { type: 'openComfyModelFolder', operation })),
      h('div', { class: 'hint' }, 'Built-in workflow. ', chooseLink, ' ',
        link('Save it as a starting point…', 'Save this built-in workflow as a file you can open in ComfyUI, change, and export again as your own', { type: 'saveStarterWorkflow', operation })));
  }));
  startComfyButton.disabled = !ai.comfyIsLocal;
  startComfyWrapper.title = ai.comfyIsLocal
    ? `Starts ComfyUI on this computer in a VS Code terminal named "ComfyUI", where you can read its output and stop it. ` +
      `The first time, Brikstep asks for the folder ComfyUI is installed in. ` +
      `Enabled because the ComfyUI address (${ai.comfyuiHost}) points at this computer.`
    : `Starts ComfyUI on this computer. Disabled because the ComfyUI address (${ai.comfyuiHost}) points at another computer, ` +
      `and Brikstep can only start ComfyUI on this one. To enable it, set the "brikstep.comfyuiHost" setting to an address on localhost or 127.0.0.1.`;
  imageNote.textContent = ai.comfyReachable ? '' : `ComfyUI is not reachable at ${ai.comfyuiHost}, so its installed models cannot be listed. Is it running?`;
  aiSavedIn.textContent = ai.savedIn;
  aiNote.textContent = ai.ollamaModels.length === 0 ? `No local models found at ${ai.ollamaHost}. Is Ollama running?` : '';
}
