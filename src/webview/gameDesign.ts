/**
 * The Game Design form, running inside the Game Design editor tab.
 *
 * How it works:
 *   - The form is built once, from the shared field list (src/model/fields.ts).
 *   - Every time the design document changes, the extension sends the whole document ('state').
 *     The form then only updates values; a field the user is typing in is left alone.
 *   - When the user edits a field, the change is sent to the extension, which writes it into the
 *     Markdown file. The file stays the single source of truth.
 *   - The UI, level, entity, event and questchain trees work the same way (src/webview/treeView.ts); each has a detail card
 *     on its right for the selected item, redrawn on each state except while the user types in it.
 */

import { connect, h, setValue, debounce, linesToList, statusLine } from './common';
import { GDD_SECTIONS, SimpleField, getField } from '../model/fields';
import { VISUAL_TYPES, EVENT_TRIGGERS, QUEST_PRESENTATIONS, fileTypesFor } from '../model/designDocument';
import type { DesignDocument, LinkedFile } from '../model/designDocument';
import type { GameDesignToWebview, GameDesignFromWebview, EntityChanges, LevelChanges, UiChanges, EventChanges, QuestChanges, TreeName, FileTreeName } from '../shared/messages';
import { TreeView } from './treeView';
import { FilesList } from './filesList';
import { cleanId, idProblem } from '../model/tree';

const send = connect<GameDesignToWebview, GameDesignFromWebview>(onMessage);
const app = document.getElementById('app')!;

/**
 * The folded sections as the extension last knew them, so only real changes are sent. The page
 * starts with every section open, which must not be saved over what the extension remembers.
 */
let knownFolded = '[]';
/** The last document received from the extension. */
let design: DesignDocument | undefined;
/** The IDs of the entities that have a folder of generated files (assets/<id>/). */
let assetFolders: string[] = [];
/** The paths of linked files that do not exist on disk. */
let missingFiles: string[] = [];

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
    h('button', { class: 'link', text: 'Fold all', title: 'Fold every section away, to see only the headings', on: { click: () => foldAll(false) } }),
    h('button', { class: 'link', text: 'Unfold all', on: { click: () => foldAll(true) } }),
    h('button', { class: 'secondary', text: 'Open as text', title: 'Edit the Markdown file directly',
      on: { click: () => send({ type: 'openAsText' }) } }),
    h('button', { class: 'secondary', text: 'AI models', title: 'Choose which AI model runs each step (opens the AI models tab)',
      on: { click: () => send({ type: 'openWorkflow', id: 'aiModels' }) } }),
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
const uiTree = new TreeView('ui', 'No UI elements yet.', message => send(message), () => { if (design) { updateUiEditor(design); } });
const uiEditor = h('div', { class: 'editor-box' });
const levelTree = new TreeView('levels', 'No levels yet.', message => send(message), () => { if (design) { updateLevelEditor(design); } });
const entityTree = new TreeView('entities', 'No entities yet.', message => send(message), () => { if (design) { updateEntityEditor(design); } });
const eventTree = new TreeView('events', 'No events yet.', message => send(message), () => { if (design) { updateEventEditor(design); } });
const questTree = new TreeView('quests', 'No questchains yet.', message => send(message), () => { if (design) { updateQuestEditor(design); } });
const eventEditor = h('div', { class: 'editor-box' });
const questEditor = h('div', { class: 'editor-box' });
const levelEditor = h('div', { class: 'editor-box' });
const entityEditor = h('div', { class: 'editor-box' });
/**
 * Each section of the form can be folded away by clicking its heading, since many are filled in
 * once and then left alone. A folded section shows a short preview of its content in the heading.
 * Which sections are folded is remembered by the extension, per project.
 */
const sectionBoxes = new Map<string, { details: HTMLDetailsElement; preview: HTMLElement }>();

/** Folds or unfolds every section at once. */
function foldAll(open: boolean): void {
  for (const { details } of sectionBoxes.values()) { details.open = open; }
}

function saveFolded(): void {
  const headings = [...sectionBoxes].filter(([, box]) => !box.details.open).map(([heading]) => heading);
  if (JSON.stringify(headings) === knownFolded) { return; }
  knownFolded = JSON.stringify(headings);
  send({ type: 'setFolded', headings });
}

for (const section of GDD_SECTIONS) {
  const preview = h('span', { class: 'section-preview' });
  const details = h('details', { class: 'section', attrs: { open: '' } },
    h('summary', { title: 'Click to fold or unfold this section' }, h('h2', { text: section.heading }), preview));
  // 'toggle' fires after the section opened or closed, also when foldAll changes it.
  details.addEventListener('toggle', saveFolded);
  sectionBoxes.set(section.heading, { details, preview });
  form.append(details);
  /** Puts the section's content inside its foldable box. */
  const add = (...children: HTMLElement[]) => details.append(...children);
  if (section.field) {
    add(fieldBlock(section.field, false));
  }
  if (section.subfields) {
    add(h('div', { class: 'columns' }, ...section.subfields.map(f => fieldBlock(f, true))));
  }
  if (section.tree === 'ui') {
    add(h('div', { class: 'hint', text: 'Every menu, screen, HUD part, button and panel of the game, each a separate thing to design and generate. Put the parts of a menu or of the HUD inside it. A part inherits the properties of what it is in. Drag to reorder, as in the other trees.' }));
    add(h('div', { class: 'split' },
      h('div', {}, uiTree.el, addRow('New UI element name', name => { uiTree.expectNewItem(); send({ type: 'addUiElement', name }); })),
      uiEditor));
  }
  if (section.tree === 'levels') {
    add(h('div', { class: 'hint', text: 'Levels, and the places inside them, as deep as the game needs: for example world, continent, country, city, street, house, floor, room. A place inherits the music and properties of the places it is in. Drag to reorder: drop on the top or bottom of a row to place it before or after, in the middle to put it inside.' }));
    add(h('div', { class: 'split' },
      h('div', {}, levelTree.el, addRow('New level name', name => { levelTree.expectNewItem(); send({ type: 'addLevel', name }); })),
      levelEditor));
  }
  if (section.tree === 'entities') {
    add(h('div', { class: 'hint', text: 'Every character, enemy, item and object. An entity inside another one inherits its mechanics. Drag to reorder: drop on the top or bottom of a row to place it before or after, in the middle to put it inside.' }));
    add(h('div', { class: 'split' },
      h('div', {}, entityTree.el, addRow('New entity name', name => { entityTree.expectNewItem(); send({ type: 'addEntity', name }); })),
      entityEditor));
  }
  if (section.tree === 'events') {
    add(h('div', { class: 'hint', text: 'Things that happen in the game: an entity dies, an item is obtained, an area is discovered. Quests start, end and play effects on them. Put events inside another one to group them.' }));
    add(h('div', { class: 'split' },
      h('div', {}, eventTree.el, addRow('New event name', name => { eventTree.expectNewItem(); send({ type: 'addEvent', name }); })),
      eventEditor));
  }
  if (section.tree === 'quests') {
    add(h('div', { class: 'hint', text: 'Each questchain holds its quests, in the order the player gets them. Add a questchain here, then add quests with the button in its card. Drag quests to reorder them or to move them to another questchain.' }));
    add(h('div', { class: 'split' },
      h('div', {}, questTree.el, addRow('New questchain name', name => { questTree.expectNewItem(); send({ type: 'addQuest', name }); })),
      questEditor));
  }
}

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
      assetFolders = message.assetFolders;
      missingFiles = message.missingFiles;
      errorPanel.hidden = true;
      form.hidden = false;
      applyState(message.design, message.presets);
      break;
    case 'folded':
      // Restore the sections the user folded earlier; restoring them is not a change to save.
      for (const [heading, { details }] of sectionBoxes) { details.open = !message.headings.includes(heading); }
      knownFolded = JSON.stringify([...sectionBoxes.keys()].filter(heading => message.headings.includes(heading)));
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

function applyState(doc: DesignDocument, presets: string[]): void {
  setValue(nameInput, doc.name);
  if (presetSelect.options.length !== presets.length) {
    presetSelect.replaceChildren(...presets.map(p => h('option', { text: p, attrs: { value: p } })));
  }
  for (const [key, input] of fieldInputs) {
    const value = getField(doc, key as SimpleField['key']);
    setValue(input, Array.isArray(value) ? value.join('\n') : value);
  }
  updatePreviews(doc);
  uiTree.render(doc.ui.map(u => ({ id: u.id, name: u.name, parentId: u.parentId, note: u.kind })));
  updateUiEditor(doc);
  if (uiTree.takeJustAdded()) { focusName(uiName); }
  levelTree.render(doc.levels.map(l => ({ id: l.id, name: l.name, parentId: l.parentId, note: l.kind })));
  entityTree.render(doc.entities.map(e => ({ id: e.id, name: e.name, parentId: e.parentId, note: e.visualType === 'None' ? 'group' : e.visualType })));
  updateLevelEditor(doc);
  updateEntityEditor(doc);
  if (levelTree.takeJustAdded()) { focusName(levelName); }
  if (entityTree.takeJustAdded()) { focusName(entityName); }
  eventTree.render(doc.events.map(e => ({ id: e.id, name: e.name, parentId: e.parentId, note: e.trigger })));
  updateEventEditor(doc);
  if (eventTree.takeJustAdded()) { focusName(eventName); }
  questTree.render(doc.quests.map(q => ({ id: q.id, name: q.name, parentId: q.parentId, note: q.parentId ? undefined : 'questchain' })));
  updateQuestEditor(doc);
  if (questTree.takeJustAdded()) { focusName(questName); }
}

/**
 * The ID field of a detail card. The ID is checked while typing (unique in its tree, plain
 * characters) and only sent when the field is left or Enter is pressed, so half-typed IDs are
 * never used. The items inside follow the new ID.
 */
function idField(tree: TreeName, view: TreeView, itemsOf: (doc: DesignDocument) => { id: string; name: string; parentId?: string }[]) {
  const input = h('input', { attrs: { type: 'text', spellcheck: 'false', 'aria-label': 'ID' } });
  const problem = h('div', { class: 'hint error-text' });
  const warning = h('div', { class: 'hint warning-text' });
  const check = (): string | undefined => {
    const id = view.selectedId;
    if (!design || !id) { return undefined; }
    const wanted = cleanId(input.value);
    return wanted === id ? undefined : idProblem(itemsOf(design), id, wanted);
  };
  /** For an entity with generated files: say that their folder is renamed too. */
  const warn = (): void => {
    const id = view.selectedId;
    const wanted = cleanId(input.value);
    const moves = tree === 'entities' && !!id && wanted !== id && !check() && assetFolders.includes(id);
    warning.textContent = moves
      ? `This entity has generated files. Their folder assets/${id} will be renamed to assets/${wanted} (with git mv when Git tracks them), and the design document is saved at once. Ctrl+Z does not move the folder back: change the ID again for that.`
      : '';
  };
  input.addEventListener('input', () => { problem.textContent = check() ?? ''; warn(); });
  input.addEventListener('change', () => {
    const id = view.selectedId;
    const wanted = cleanId(input.value);
    if (!id || wanted === id) { input.value = id ?? ''; problem.textContent = ''; warning.textContent = ''; return; }
    const why = check();
    if (why) { problem.textContent = why; return; }
    problem.textContent = '';
    warning.textContent = '';
    input.value = wanted;
    send({ type: 'changeId', tree, id, newId: wanted });
  });
  input.addEventListener('keydown', e => {
    if (e.key === 'Escape') { input.value = view.selectedId ?? ''; problem.textContent = ''; warning.textContent = ''; input.blur(); }
  });
  const el = h('div', {},
    h('label', { class: 'field', text: 'ID' }), input,
    h('div', { class: 'hint', text: 'Links items together (Parent) and names their asset folders. Lower-case words joined by hyphens, unique in this tree. Press Enter to change it; the items inside follow.' }),
    problem, warning);
  return {
    el,
    update(id: string): void {
      // While the user is typing a new ID, keep what they typed.
      if (document.activeElement !== input) { input.value = id; problem.textContent = ''; warning.textContent = ''; }
    },
  };
}

/** Puts the cursor in a new item's Name field with its text selected, so typing replaces it. */
function focusName(input: HTMLInputElement): void {
  input.focus();
  input.select();
}

/** The Files list of a detail card, for the item selected in `view`. */
function filesFor(tree: FileTreeName, view: TreeView, save: (id: string, files: LinkedFile[]) => void): FilesList {
  return new FilesList(
    files => { if (view.selectedId) { save(view.selectedId, files); } },
    index => { if (view.selectedId) { send({ type: 'chooseFile', tree, id: view.selectedId, index }); } },
    path => send({ type: 'openFile', path }));
}

/** The short text after a section's heading, telling what is in it (shown when it is folded). */
function updatePreviews(doc: DesignDocument): void {
  for (const section of GDD_SECTIONS) {
    let text = '';
    if (section.tree === 'ui') {
      text = doc.ui.length === 0 ? 'empty' : `${doc.ui.length} element${doc.ui.length === 1 ? '' : 's'}: ${doc.ui.filter(u => !u.parentId).map(u => u.name).join(', ')}`;
    } else if (section.tree === 'levels') {
      text = doc.levels.length === 0 ? 'empty' : `${doc.levels.length} level${doc.levels.length === 1 ? '' : 's'}: ${doc.levels.filter(l => !l.parentId).map(l => l.name).join(', ')}`;
    } else if (section.tree === 'entities') {
      text = doc.entities.length === 0 ? 'empty' : `${doc.entities.length} entit${doc.entities.length === 1 ? 'y' : 'ies'}: ${doc.entities.map(e => e.name).join(', ')}`;
    } else if (section.tree === 'events') {
      text = doc.events.length === 0 ? 'empty' : `${doc.events.length} event${doc.events.length === 1 ? '' : 's'}: ${doc.events.map(e => e.name).join(', ')}`;
    } else if (section.tree === 'quests') {
      const chains = doc.quests.filter(q => !q.parentId);
      text = chains.length === 0 ? 'empty' : chains.map(c => `${c.name} (${doc.quests.filter(q => q.parentId === c.id).length})`).join(', ');
    } else {
      const fields = [...(section.field ? [section.field] : []), ...(section.subfields ?? [])];
      const values = fields.map(f => getField(doc, f.key)).map(v => (Array.isArray(v) ? v.join(', ') : v).trim()).filter(Boolean);
      text = values.length === 0 ? 'empty' : values.join(' · ');
    }
    const preview = sectionBoxes.get(section.heading)?.preview;
    if (preview) {
      preview.textContent = text.replace(/\s+/g, ' ');
      preview.title = text;
    }
  }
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

// ----- UI element card -----

/** Suggestions for the kind of a UI element; any other word works too. */
const UI_KINDS = ['Menu', 'Screen', 'HUD', 'HUD element', 'Button', 'Panel', 'Dialog', 'Icon', 'Bar', 'Counter', 'Text', 'Cursor', 'Font'];

const uiId = idField('ui', uiTree, d => d.ui);
const uiName = h('input', { attrs: { type: 'text', 'aria-label': 'UI element name' } });
const uiKind = h('input', { attrs: { type: 'text', list: 'ui-kinds', placeholder: 'For example Menu, HUD element or Button', 'aria-label': 'Kind' } });
const uiDescription = h('textarea', { attrs: { rows: '3', placeholder: 'What it is for and what it shows', 'aria-label': 'Description' } });
const uiVisualHints = h('textarea', { attrs: { rows: '2', placeholder: 'One per line: how it looks', 'aria-label': 'Visual hints' } });
const uiProperties = h('textarea', { attrs: { rows: '3', placeholder: 'One per line, as name: value (for example Position: top left)', 'aria-label': 'Properties' } });
const uiInheritedProperties = h('div', { class: 'hint' });
const uiInfo = h('div', { class: 'hint' });
const uiMoves = h('div');
const uiFiles = filesFor('ui', uiTree, (id, files) => send({ type: 'updateUiElement', id, changes: { files } }));
const uiFields = h('div', {},
  h('label', { class: 'field', text: 'Name' }), uiName,
  uiId.el,
  h('label', { class: 'field', text: 'Kind' }), uiKind,
  h('datalist', { attrs: { id: 'ui-kinds' } }, ...UI_KINDS.map(k => h('option', { attrs: { value: k } }))),
  h('label', { class: 'field', text: 'Description' }), uiDescription,
  h('label', { class: 'field', text: 'Visual hints' }), uiVisualHints,
  h('label', { class: 'field', text: 'Properties' }), uiProperties, uiInheritedProperties,
  uiFiles.el,
  uiInfo,
  uiMoves,
  h('div', { class: 'toolbar' },
    h('button', { class: 'secondary', text: '+ Add inside', title: 'Add a UI element inside this one',
      on: { click: () => { if (uiTree.selectedId) { uiTree.expectNewItem(); send({ type: 'addUiElement', name: '', parentId: uiTree.selectedId }); } } } }),
    h('button', { class: 'secondary', text: 'Remove UI element', on: { click: () => { if (uiTree.selectedId) { send({ type: 'removeUiElement', id: uiTree.selectedId }); } } } })),
);
const noUi = h('div', { class: 'hint', text: 'Select a UI element in the tree to edit it.' });
uiEditor.append(noUi, uiFields);

function uiChange(input: HTMLInputElement | HTMLTextAreaElement, changes: () => UiChanges): void {
  onEdit(input, () => { if (uiTree.selectedId) { send({ type: 'updateUiElement', id: uiTree.selectedId, changes: changes() }); } });
}
uiChange(uiName, () => ({ name: uiName.value }));
uiChange(uiKind, () => ({ kind: uiKind.value }));
uiChange(uiDescription, () => ({ description: uiDescription.value }));
uiChange(uiVisualHints, () => ({ visualHints: linesToList(uiVisualHints.value) }));
uiChange(uiProperties, () => ({ properties: parsePairs(uiProperties.value) }));

function updateUiEditor(doc: DesignDocument): void {
  const element = doc.ui.find(u => u.id === uiTree.selectedId);
  noUi.hidden = !!element;
  uiFields.hidden = !element;
  if (!element) { return; }
  setValue(uiName, element.name);
  uiId.update(element.id);
  setValue(uiKind, element.kind ?? '');
  setValue(uiDescription, element.description ?? '');
  setValue(uiVisualHints, (element.visualHints ?? []).join('\n'));
  setValue(uiProperties, pairsToText(element.properties));
  const parents = ancestors(doc.ui, element.id);
  const inherited = inheritedText(doc.ui, element.id, element.properties ?? {}, u => u.properties);
  uiInheritedProperties.textContent = inherited ? `Inherited: ${inherited}` : '';
  uiInfo.textContent = parents.length > 0 ? `Inside ${parents.map(p => p.name).join(' / ')}` : 'Top level';
  uiFiles.update(element.files ?? [], fileTypesFor('ui'), missingFiles);
  uiMoves.replaceChildren(uiTree.moveButtons());
}

// ----- Level card -----

/** Suggestions for the kind of a level; any other word works too. */
const LEVEL_KINDS = ['World', 'Continent', 'Country', 'Province', 'Region', 'City', 'Neighbourhood', 'Street', 'House', 'Floor', 'Room', 'Level', 'Area', 'Zone', 'Chapter', 'Dungeon'];

const levelId = idField('levels', levelTree, d => d.levels);
const levelName = h('input', { attrs: { type: 'text', 'aria-label': 'Level name' } });
const levelKind = h('input', { attrs: { type: 'text', list: 'level-kinds', placeholder: 'For example City or Room', 'aria-label': 'Kind' } });
const levelMusic = h('input', { attrs: { type: 'text', 'aria-label': 'Music' } });
const levelDescription = h('textarea', { attrs: { rows: '3', 'aria-label': 'Description' } });
const levelProperties = h('textarea', { attrs: { rows: '3', placeholder: 'One per line, as name: value (for example Climate: cold)', 'aria-label': 'Properties' } });
const levelInheritedProperties = h('div', { class: 'hint' });
const levelInfo = h('div', { class: 'hint' });
const levelMoves = h('div');
const levelFiles = filesFor('levels', levelTree, (id, files) => send({ type: 'updateLevel', id, changes: { files } }));
const levelFields = h('div', {},
  h('label', { class: 'field', text: 'Name' }), levelName,
  levelId.el,
  h('label', { class: 'field', text: 'Kind' }), levelKind,
  h('datalist', { attrs: { id: 'level-kinds' } }, ...LEVEL_KINDS.map(k => h('option', { attrs: { value: k } }))),
  h('label', { class: 'field', text: 'Music' }), levelMusic,
  h('label', { class: 'field', text: 'Description' }), levelDescription,
  h('label', { class: 'field', text: 'Properties' }), levelProperties, levelInheritedProperties,
  levelFiles.el,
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
  levelId.update(level.id);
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
  levelInfo.textContent = parents.length > 0 ? `Inside ${parents.map(p => p.name).join(' / ')}` : 'Top level';
  levelFiles.update(level.files ?? [], fileTypesFor('levels'), missingFiles);
  levelMoves.replaceChildren(levelTree.moveButtons());
}

// ----- Entity card -----

// The entity editor's inputs are created once and reused for whichever entity is selected.
const entityId = idField('entities', entityTree, d => d.entities);
const entityName = h('input', { attrs: { type: 'text', 'aria-label': 'Entity name' } });
const entityVisualType = h('select', { attrs: { 'aria-label': 'Type' } },
  h('option', { text: '(not chosen)', attrs: { value: '' } }), ...VISUAL_TYPES.map(v => h('option', { text: v, attrs: { value: v } })));
const entityDescription = h('textarea', { attrs: { rows: '3', 'aria-label': 'Description' } });
const entityVisualHints = h('textarea', { attrs: { rows: '2', placeholder: 'One per line', 'aria-label': 'Visual hints' } });
const entityAnimations = h('textarea', { attrs: { rows: '2', placeholder: 'One per line', 'aria-label': 'Animations' } });
const entitySoundEffects = h('textarea', { attrs: { rows: '2', placeholder: 'One per line', 'aria-label': 'Sound effects' } });
const entityMechanics = h('textarea', { attrs: { rows: '3', placeholder: 'One per line, as name: value (for example HP: 100)', 'aria-label': 'Mechanics' } });
const entityInfo = h('div', { class: 'hint' });
const entityInheritedMechanics = h('div', { class: 'hint' });
const entityMoves = h('div');
const entityFiles = filesFor('entities', entityTree, (id, files) => send({ type: 'updateEntity', id, changes: { files } }));
const entityFields = h('div', {},
  h('label', { class: 'field', text: 'Name' }), entityName,
  entityId.el,
  h('label', { class: 'field', text: 'Type' }), entityVisualType,
  h('div', { class: 'hint', text: 'Decides which asset pipeline applies to this entity. None: a grouping entry (such as "Enemies") that is never generated; it only holds what the entities inside it share.' }),
  h('label', { class: 'field', text: 'Description' }), entityDescription,
  h('label', { class: 'field', text: 'Visual hints' }), entityVisualHints,
  h('label', { class: 'field', text: 'Animations' }), entityAnimations,
  h('label', { class: 'field', text: 'Sound effects' }), entitySoundEffects,
  h('label', { class: 'field', text: 'Mechanics' }), entityMechanics, entityInheritedMechanics,
  entityFiles.el,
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
  entityId.update(entity.id);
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
    parents.length > 0 ? `Inside ${parents.map(p => p.name).join(' / ')}` : 'Top level',
    art ? `Concept art: ${art.prompts.length} prompts, ${art.conceptImages.length} images, ${art.tPoses.length} T-poses` : '',
    entity.models ? `3D models: ${entity.models.length}` : '',
    entity.sounds ? `Generated sounds: ${entity.sounds.reduce((sum, s) => sum + s.files.length, 0)}` : '',
  ].filter(Boolean).join(' · ');
  entityFiles.update(entity.files ?? [], fileTypesFor('entities', entity.visualType), missingFiles);
  entityMoves.replaceChildren(entityTree.moveButtons());
}

// ----- Event card -----

const eventId = idField('events', eventTree, d => d.events);
const eventName = h('input', { attrs: { type: 'text', 'aria-label': 'Event name' } });
const eventTrigger = h('input', { attrs: { type: 'text', list: 'event-triggers', placeholder: 'For example Entity dies: Wolf king', 'aria-label': 'Trigger' } });
const eventInfo = h('div', { class: 'hint' });
const eventMoves = h('div');
const eventFields = h('div', {},
  h('label', { class: 'field', text: 'Name' }), eventName,
  eventId.el,
  h('label', { class: 'field', text: 'Trigger' }), eventTrigger,
  h('datalist', { attrs: { id: 'event-triggers' } }, ...EVENT_TRIGGERS.map(t => h('option', { attrs: { value: t } }))),
  h('div', { class: 'hint', text: 'What makes the event happen.' }),
  eventInfo,
  eventMoves,
  h('div', { class: 'toolbar' },
    h('button', { class: 'secondary', text: '+ Add inside', title: 'Add an event inside this one, to group them',
      on: { click: () => { if (eventTree.selectedId) { eventTree.expectNewItem(); send({ type: 'addEvent', name: '', parentId: eventTree.selectedId }); } } } }),
    h('button', { class: 'secondary', text: 'Remove event', on: { click: () => { if (eventTree.selectedId) { send({ type: 'removeEvent', id: eventTree.selectedId }); } } } })),
);
const noEvent = h('div', { class: 'hint', text: 'Select an event in the tree to edit it.' });
eventEditor.append(noEvent, eventFields);

function eventChange(input: HTMLInputElement, changes: () => EventChanges): void {
  onEdit(input, () => { if (eventTree.selectedId) { send({ type: 'updateEvent', id: eventTree.selectedId, changes: changes() }); } });
}
eventChange(eventName, () => ({ name: eventName.value }));
eventChange(eventTrigger, () => ({ trigger: eventTrigger.value }));

function updateEventEditor(doc: DesignDocument): void {
  const event = doc.events.find(e => e.id === eventTree.selectedId);
  noEvent.hidden = !!event;
  eventFields.hidden = !event;
  if (!event) { return; }
  setValue(eventName, event.name);
  eventId.update(event.id);
  setValue(eventTrigger, event.trigger ?? '');
  const effectOn = (effect: string) => effect.slice(0, Math.max(0, effect.indexOf(':'))).trim() === event.id;
  const users = doc.quests.filter(q => q.availableOn === event.id || q.endsOn === event.id || q.eventEffects?.some(effectOn));
  eventInfo.textContent = users.length > 0 ? `Used by: ${users.map(q => q.name).join(', ')}` : 'Not used by any quest yet.';
  eventMoves.replaceChildren(eventTree.moveButtons());
}

// ----- Questchain and quest card -----

const questId = idField('quests', questTree, d => d.quests);
const questName = h('input', { attrs: { type: 'text', 'aria-label': 'Quest name' } });
/** The events, offered as suggestions wherever a quest names one. */
const eventOptions = h('datalist', { attrs: { id: 'quest-events' } });
const questAvailableOn = h('input', { attrs: { type: 'text', list: 'quest-events', placeholder: 'The ID of an event', 'aria-label': 'Available on' } });
const questAvailableHint = h('div', { class: 'hint' });
const questPresentedBy = h('input', { attrs: { type: 'text', list: 'quest-presentations', placeholder: "For example Added to an entity's dialog: Old miner", 'aria-label': 'Presented by' } });
const questStartText = h('textarea', { attrs: { rows: '3', 'aria-label': 'Start text' } });
const questProgressionText = h('textarea', { attrs: { rows: '3', placeholder: 'What the player reads while the quest is not finished yet', 'aria-label': 'Progression text' } });
const questObjectives = h('textarea', { attrs: { rows: '3', placeholder: 'One per line', 'aria-label': 'Objectives' } });
const questCompletionText = h('textarea', { attrs: { rows: '3', 'aria-label': 'Completion text' } });
const questEffects = h('textarea', { attrs: { rows: '3', placeholder: 'One per line, as event ID: what happens (for example wolf-king-dies: play the victory music)', 'aria-label': 'Event effects' } });
const questEffectsHint = h('div', { class: 'hint' });
const questEndsOn = h('input', { attrs: { type: 'text', list: 'quest-events', placeholder: 'The ID of an event', 'aria-label': 'Ends on' } });
const questEndsHint = h('div', { class: 'hint' });
const questRewards = h('textarea', { attrs: { rows: '3', placeholder: 'One per line, as name: value (for example XP: 100, Items: Wolf pelt, Currency: 50 gold)', 'aria-label': 'Rewards' } });
const questInfo = h('div', { class: 'hint' });
const questMoves = h('div');
/** The fields only a quest has; hidden for a questchain. */
const questOnly = h('div', {},
  h('label', { class: 'field', text: 'Available on' }), questAvailableOn, eventOptions, questAvailableHint,
  h('label', { class: 'field', text: 'Presented by' }), questPresentedBy,
  h('datalist', { attrs: { id: 'quest-presentations' } }, ...QUEST_PRESENTATIONS.map(p => h('option', { attrs: { value: p } }))),
  h('label', { class: 'field', text: 'Start text' }), questStartText,
  h('label', { class: 'field', text: 'Progression text' }), questProgressionText,
  h('label', { class: 'field', text: 'Objectives' }), questObjectives,
  h('label', { class: 'field', text: 'Completion text' }), questCompletionText,
  h('label', { class: 'field', text: 'Event effects' }), questEffects,
  h('div', { class: 'hint', text: 'Animations, sounds, music, voice lines, cutscenes and so on that events set off during this quest.' }), questEffectsHint,
  h('label', { class: 'field', text: 'Ends on' }), questEndsOn, questEndsHint,
  h('div', { class: 'hint', text: 'To lead to the next quest, make that one available on the same event.' }),
  h('label', { class: 'field', text: 'Rewards' }), questRewards,
);
const questFields = h('div', {},
  h('label', { class: 'field', text: 'Name' }), questName,
  questId.el,
  questOnly,
  questInfo,
  questMoves,
  h('div', { class: 'toolbar' },
    h('button', { class: 'secondary', text: '+ Add quest', title: 'Add a quest at the end of this questchain',
      on: { click: () => {
        const selected = design?.quests.find(q => q.id === questTree.selectedId);
        if (selected) { questTree.expectNewItem(); send({ type: 'addQuest', name: '', parentId: selected.parentId ?? selected.id }); }
      } } }),
    h('button', { class: 'secondary', text: 'Remove', title: 'Remove this quest, or this questchain with its quests',
      on: { click: () => { if (questTree.selectedId) { send({ type: 'removeQuest', id: questTree.selectedId }); } } } })),
);
const noQuest = h('div', { class: 'hint', text: 'Select a questchain or quest in the tree to edit it.' });
questEditor.append(noQuest, questFields);

function questChange(input: HTMLInputElement | HTMLTextAreaElement, changes: () => QuestChanges): void {
  onEdit(input, () => { if (questTree.selectedId) { send({ type: 'updateQuest', id: questTree.selectedId, changes: changes() }); } });
}
questChange(questName, () => ({ name: questName.value }));
questChange(questAvailableOn, () => ({ availableOn: questAvailableOn.value }));
questChange(questPresentedBy, () => ({ presentedBy: questPresentedBy.value }));
questChange(questStartText, () => ({ startText: questStartText.value }));
questChange(questProgressionText, () => ({ progressionText: questProgressionText.value }));
questChange(questObjectives, () => ({ objectives: linesToList(questObjectives.value) }));
questChange(questCompletionText, () => ({ completionText: questCompletionText.value }));
questChange(questEffects, () => ({ eventEffects: linesToList(questEffects.value) }));
questChange(questEndsOn, () => ({ endsOn: questEndsOn.value }));
questChange(questRewards, () => ({ rewards: parsePairs(questRewards.value) }));

/** What an event ID in a quest means, or that there is no such event. */
function eventHint(doc: DesignDocument, id: string | undefined): string {
  if (!id) { return ''; }
  const event = doc.events.find(e => e.id === id);
  return event ? `${event.name}${event.trigger ? ` (${event.trigger})` : ''}` : `There is no event with the ID "${id}" yet; add it under Events.`;
}

function updateQuestEditor(doc: DesignDocument): void {
  const quest = doc.quests.find(q => q.id === questTree.selectedId);
  noQuest.hidden = !!quest;
  questFields.hidden = !quest;
  if (!quest) { return; }
  setValue(questName, quest.name);
  questId.update(quest.id);
  const chain = doc.quests.find(q => q.id === quest.parentId);
  questOnly.hidden = !chain;
  const inChain = doc.quests.filter(q => q.parentId === (chain ?? quest).id);
  questInfo.textContent = chain ? `Quest ${inChain.indexOf(quest) + 1} of ${inChain.length} in ${chain.name}` : `Questchain with ${inChain.length} quest${inChain.length === 1 ? '' : 's'}`;
  eventOptions.replaceChildren(...doc.events.map(e => h('option', { text: e.name, attrs: { value: e.id } })));
  setValue(questAvailableOn, quest.availableOn ?? '');
  questAvailableHint.textContent = eventHint(doc, quest.availableOn);
  setValue(questPresentedBy, quest.presentedBy ?? '');
  setValue(questStartText, quest.startText ?? '');
  setValue(questProgressionText, quest.progressionText ?? '');
  setValue(questObjectives, (quest.objectives ?? []).join('\n'));
  setValue(questCompletionText, quest.completionText ?? '');
  setValue(questEffects, (quest.eventEffects ?? []).join('\n'));
  const unknown = (quest.eventEffects ?? []).map(e => e.split(':')[0].trim()).filter(id => !doc.events.some(e => e.id === id));
  questEffectsHint.textContent = unknown.length > 0 ? `No event has the ID ${[...new Set(unknown)].map(id => `"${id}"`).join(', ')} yet.` : '';
  setValue(questEndsOn, quest.endsOn ?? '');
  questEndsHint.textContent = eventHint(doc, quest.endsOn);
  setValue(questRewards, pairsToText(quest.rewards));
  questMoves.replaceChildren(questTree.moveButtons());
}
