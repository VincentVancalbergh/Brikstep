/**
 * The 3D Entities tab, running inside its webview.
 *
 * A table that shows the entity tree, to look at but not to edit. A 3D entity's row has the picture
 * its model is made from and the models made so far. Entities without a 3D type that hold 3D
 * entities (such as "Enemies") are shown as groups: ticking one ticks everything in it. The user ticks entities and presses "Make 3D models"; clicking a model's preview chooses it.
 * The previews show each model from the front, both sides and the back.
 */

import { connect, h, statusLine } from './common';
import { SearchItem, TreeRow, findInTree, treeRows, wantedInside } from '../shared/treeFilter';
import type { Entities3dFromWebview, Entities3dToWebview, ModelEntityView, ModelView } from '../shared/messages';

const send = connect<Entities3dToWebview, Entities3dFromWebview>(onMessage);
const app = document.getElementById('app')!;

/** The entities the user ticked. Kept here, so ticks survive the redraws after each result. */
const selected = new Set<string>();
let entities: ModelEntityView[] = [];
let tree: SearchItem[] = [];
/** For every entity with 3D entities inside it, at any depth: the IDs of those. */
let inside = new Map<string, string[]>();
let running = false;

// ----- Page skeleton (built once) -----

const status = statusLine();
const documentLabel = h('span', { class: 'hint' });
const countInput = h('input', { class: 'inline', attrs: { type: 'number', min: '1', max: '8', value: '2', 'aria-label': 'Models per entity', style: 'width: 4em' } });
const facesInput = h('input', { class: 'inline', attrs: { type: 'number', min: '500', max: '1000000', step: '500', value: '50000', 'aria-label': 'Faces per model', style: 'width: 7em' } });
const useConcept = h('input', { attrs: { type: 'checkbox' }, on: { change: () => send({ type: 'useConcept', value: useConcept.checked }) } });
const runButton = h('button', { text: 'Make 3D models', on: { click: () =>
  send({ type: 'run', entityIds: [...selected], count: Number(countInput.value), faces: facesInput.value.trim() ? Number(facesInput.value) : NaN }) } });
const searchInput = h('input', { class: 'inline', attrs: { type: 'search', placeholder: 'Search entities', 'aria-label': 'Search entities', style: 'width: 18em' },
  title: 'Looks in the name, ID, type and description. With several words, all of them must be there.', on: { input: () => render() } });
const withChildren = h('input', { attrs: { type: 'checkbox' }, on: { change: () => render() } });
const shownCount = h('span', { class: 'hint' });
const hiddenTicks = h('span', { class: 'hint' });
const untickHidden = h('button', { class: 'link', text: 'untick them', on: { click: () => {
  const shown = new Set(shownRows().map(r => r.item.id));
  for (const id of [...selected]) { if (!shown.has(id)) { selected.delete(id); } }
  render();
} } });
/** Ticks every row shown; a group's row stands for all 3D entities in it. */
const selectAll = h('input', { attrs: { type: 'checkbox', 'aria-label': 'Select all shown entities' } });
// Entities hidden by the search keep their ticks, so several searches can be combined.
selectAll.addEventListener('change', () => tickAll(shownRows().flatMap(r => tickedBy(r.item.id)), selectAll.checked));
const tbody = h('tbody');
const emptyMessage = h('div');
const table = h('table', { class: 'pipeline' },
  h('thead', {}, h('tr', {}, h('th', {}, selectAll), h('th', { text: 'Entity' }), h('th', { text: 'Made from' }),
    h('th', { text: '3D models', title: 'Click a model to choose it' }))),
  tbody);

app.append(h('main', { class: 'page' },
  h('h1', { text: '3D Entities' }),
  h('div', { class: 'toolbar' },
    documentLabel,
    h('button', { class: 'link', text: 'change…', on: { click: () => send({ type: 'chooseDocument' }) } }),
    h('span', { class: 'spacer' }),
    h('button', { class: 'secondary', text: 'Edit entities in Game Design', on: { click: () => send({ type: 'openGameDesign' }) } }),
  ),
  h('div', { class: 'toolbar' },
    h('label', { text: 'Models per entity ' }, countInput),
    h('label', { text: 'Faces per model ', title: 'About how many triangles each model gets. A custom ComfyUI workflow sets its own number.' }, facesInput),
    h('label', { title: 'For objects such as a sword, which have no pose' }, useConcept, ' Without a T-pose, use the concept image'),
    h('span', { class: 'spacer' }),
    runButton,
  ),
  h('div', { class: 'hint', text: 'Tick entities, then press Make 3D models. Trellis.2 (in ComfyUI) turns each entity\'s T-pose into textured models. Click a model to continue with it in the Texturing or 3D to cloth tab. Each model is saved as soon as it is ready.' }),
  status.el,
  h('div', { class: 'toolbar' }, searchInput,
    h('label', { title: 'Also shows everything inside the found entities, however deep' }, withChildren, ' Show children of found entities'),
    shownCount, h('span', { class: 'spacer' }), hiddenTicks, untickHidden),
  emptyMessage,
  table,
));
send({ type: 'ready' });

// ----- Messages -----

function onMessage(message: Entities3dToWebview): void {
  switch (message.type) {
    case 'state':
      entities = message.entities;
      tree = message.tree;
      inside = wantedInside(tree, new Set(entities.map(e => e.id)));
      running = message.running;
      useConcept.checked = message.useConcept;
      documentLabel.textContent = `Design document: ${message.documentName}`;
      // Forget ticks of entities that no longer exist or are no longer 3D.
      for (const id of [...selected]) { if (!entities.some(e => e.id === id)) { selected.delete(id); } }
      render();
      break;
    case 'noDocument':
      entities = [];
      tree = [];
      inside = new Map();
      documentLabel.textContent = message.message;
      render();
      emptyMessage.replaceChildren();
      break;
    case 'status':
      status.show(message.status);
      break;
  }
}

// ----- Drawing the table -----

/** The rows to show: what matches the search box, as far as it is 3D or holds something 3D. */
function shownRows(): TreeRow[] {
  const found = findInTree(tree, searchInput.value, withChildren.checked);
  const is3d = new Set(entities.map(e => e.id));
  return treeRows(tree, new Set([...found].filter(id => is3d.has(id) || inside.has(id))));
}

/** The 3D entities that a row's tick box is for: the entity itself, or for a group all in it. */
function tickedBy(id: string): string[] {
  return entities.some(e => e.id === id) ? [id] : inside.get(id) ?? [];
}

/** Ticks or unticks entities, and redraws the table. */
function tickAll(ids: string[], on: boolean): void {
  for (const id of ids) { if (on) { selected.add(id); } else { selected.delete(id); } }
  render();
}

/** Sets a tick box to ticked, unticked, or a dash when only some of its entities are ticked. */
function showTick(box: HTMLInputElement, ids: string[]): void {
  const count = ids.filter(id => selected.has(id)).length;
  box.checked = count > 0 && count === ids.length;
  box.indeterminate = count > 0 && count < ids.length;
}

function render(): void {
  const rows = shownRows();
  const shown = new Set(rows.map(r => r.item.id));
  table.hidden = rows.length === 0;
  emptyMessage.replaceChildren(rows.length > 0 ? '' : h('p', { class: 'hint', text: entities.length > 0 ? 'No 3D entities were found.'
    : 'There are no entities of a 3D type. Set the Type of an entity to 3D, Composite 3D or Cloth in the Game Design tab first.' }));
  const shown3d = entities.filter(e => shown.has(e.id)).length;
  shownCount.textContent = shown3d < entities.length ? `${shown3d} of ${entities.length} 3D entities shown` : '';
  // Ticked entities are included in a run even when the search hides them, so say how many there are.
  const hidden = [...selected].filter(id => !shown.has(id)).length;
  hiddenTicks.textContent = hidden > 0 ? `${hidden} ticked but hidden by the search` : '';
  untickHidden.hidden = hidden === 0;
  runButton.textContent = selected.size > 0 ? `Make 3D models (${selected.size} ticked)` : 'Make 3D models';
  runButton.disabled = running || entities.length === 0;
  showTick(selectAll, [...new Set(rows.flatMap(r => tickedBy(r.item.id)))]);
  const views = new Map(entities.map(e => [e.id, e]));
  tbody.replaceChildren(...rows.map(row => {
    const entity = views.get(row.item.id);
    return entity ? renderRow(row, entity) : renderGroup(row);
  }));
}

/** The tick box and the name of a row, indented to its place in the tree. */
function rowStart(row: TreeRow, ...details: (Node | null)[]): HTMLElement[] {
  const ids = tickedBy(row.item.id);
  const tick = h('input', { attrs: { type: 'checkbox', 'aria-label': `Select ${row.item.name}` }, on: { change: () => tickAll(ids, tick.checked) } });
  showTick(tick, ids);
  const name = h('div', { class: 'tree-place' },
    row.hiddenAround.length > 0 ? h('div', { class: 'hint', text: `in ${row.hiddenAround.join(' / ')}` }) : null,
    h('strong', { text: row.item.name }), ...details);
  // One guide line for each level around it.
  const guides = Array.from({ length: row.depth }, () => h('span', { class: 'tree-guide' }));
  return [h('td', { class: 'select-cell' }, tick), h('td', { class: 'entity-cell' }, h('div', { class: 'tree-row' }, ...guides, name))];
}

/** A group: an entity that gets no 3D model itself, but has 3D entities inside it. */
function renderGroup(row: TreeRow): HTMLElement {
  const ids = tickedBy(row.item.id);
  const ticked = ids.filter(id => selected.has(id)).length;
  const [tick, name] = rowStart(row);
  name.setAttribute('colspan', '3');
  name.querySelector('.tree-place')!.append(
    h('span', { class: 'hint', text: `  group, 3D entities inside: ${ids.length}${ticked > 0 ? ` (${ticked} ticked)` : ''}` }));
  return h('tr', { class: 'group-row' }, tick, name);
}

function renderRow(row: TreeRow, entity: ModelEntityView): HTMLElement {
  const below = inside.get(entity.id) ?? [];
  const allBelow = below.every(id => selected.has(id));
  return h('tr', {},
    ...rowStart(row,
      h('div', { class: 'hint', text: entity.visualType ?? '' }),
      entity.parts.length > 0 ? h('div', { class: 'hint', text: `Made of its parts: ${entity.parts.join(', ')}. Tick it only if it needs a model of its own, such as a body.` }) : null,
      // Its own tick box is for its own model, so what is inside it gets a separate button.
      below.length > 0 ? h('button', { class: 'link', text: `${allBelow ? 'Untick' : 'Tick'} the ${below.length} inside it`, on: { click: () => tickAll(below, !allBelow) } }) : null,
      h('div', { class: 'hint', text: entity.description.length > 120 ? `${entity.description.slice(0, 120)}…` : entity.description })),
    h('td', {}, entity.source
      ? h('div', {}, h('div', { class: 'thumb still' }, h('img', { attrs: { src: entity.source.uri, alt: `${entity.source.label} of ${entity.name}` } })),
        h('div', { class: 'hint', text: entity.source.label }))
      : h('div', { class: 'waiting', text: entity.notReady ?? '' })),
    h('td', {}, entity.models.length > 0
      ? h('div', { class: 'thumbs' }, ...entity.models.map((m, i) => renderModel(entity, m, i)))
      : h('div', { class: 'waiting', text: 'Not made yet' })),
  );
}

function renderModel(entity: ModelEntityView, model: ModelView, index: number): HTMLElement {
  const name = model.linked ?? `Model ${index + 1}`;
  // A real button, so models can be chosen with the keyboard as well.
  const pick = h('button', { class: `model-pick${model.chosen ? ' chosen' : ''}`,
    title: `${model.path}\n${model.chosen ? 'This model is chosen' : 'Click to choose this model'}`,
    attrs: { 'aria-pressed': String(model.chosen), 'aria-label': `Choose ${name} of ${entity.name}` },
    on: { click: () => { if (!model.chosen) { send({ type: 'choose', entityId: entity.id, path: model.path }); } } } },
    model.previewUri ? h('img', { attrs: { src: model.previewUri, alt: `${name} from four sides` } })
      : h('span', { class: 'no-preview', text: model.path.split(/[\\/]/).pop()! }));
  return h('div', { class: 'model-option' }, pick,
    h('div', { class: 'model-caption' },
      model.linked ? h('span', { class: 'linked-badge', text: 'linked' }) : null,
      h('span', { text: `${name}${model.chosen ? ' (chosen)' : ''}` }),
      model.missing ? h('span', { class: 'waiting', text: 'file not found' }) : null,
      model.missing ? null : h('button', { class: 'link', text: 'Open', title: 'Open in this computer\'s 3D viewer', on: { click: () => send({ type: 'openFile', path: model.path }) } }),
      model.missing ? null : h('button', { class: 'link', text: 'Show in folder', on: { click: () => send({ type: 'revealFile', path: model.path }) } })));
}
