/**
 * The 3D Entities tab, running inside its webview.
 *
 * A table with one row per 3D entity: the picture its model is made from, and the models made so
 * far. The user ticks entities and presses "Make 3D models"; clicking a model's preview chooses it.
 * The previews show each model from the front, both sides and the back.
 */

import { connect, h, statusLine } from './common';
import { SearchItem, findInTree } from '../shared/treeFilter';
import type { Entities3dFromWebview, Entities3dToWebview, ModelEntityView, ModelView } from '../shared/messages';

const send = connect<Entities3dToWebview, Entities3dFromWebview>(onMessage);
const app = document.getElementById('app')!;

/** The entities the user ticked. Kept here, so ticks survive the redraws after each result. */
const selected = new Set<string>();
let entities: ModelEntityView[] = [];
let tree: SearchItem[] = [];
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
  const shown = new Set(shownEntities().map(e => e.id));
  for (const id of [...selected]) { if (!shown.has(id)) { selected.delete(id); } }
  render();
} } });
/** Ticks every entity shown, except those made of parts: their parts each get a model instead. */
const selectAll = h('input', { attrs: { type: 'checkbox', 'aria-label': 'Select all shown entities that are not made of parts' } });
selectAll.addEventListener('change', () => {
  // Entities hidden by the search keep their ticks, so several searches can be combined.
  for (const e of shownEntities()) {
    if (!selectAll.checked) { selected.delete(e.id); } else if (e.parts.length === 0) { selected.add(e.id); }
  }
  render();
});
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
    h('label', { title: 'Also shows everything inside the found entities, however deep. Entities without a 3D type are searched too: finding a group shows the 3D entities in it.' }, withChildren, ' Show children of found entities'),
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

/** The entities that match the search box, in tree order. */
function shownEntities(): ModelEntityView[] {
  const found = findInTree(tree, searchInput.value, withChildren.checked);
  return entities.filter(e => found.has(e.id));
}

/** What to say when the table is empty. */
function emptyText(): string {
  if (entities.length === 0) { return 'There are no entities of a 3D type. Set the Type of an entity to 3D, Composite 3D or Cloth in the Game Design tab first.'; }
  // A found group (such as "Enemies", type None) has no row of its own; its children can have one.
  if (!withChildren.checked && entities.some(e => findInTree(tree, searchInput.value, true).has(e.id))) {
    return 'Only entities without a 3D type were found. Tick "Show children of found entities" to see the 3D entities inside them.';
  }
  return 'No 3D entities were found.';
}

function render(): void {
  const shown = shownEntities();
  table.hidden = shown.length === 0;
  emptyMessage.replaceChildren(shown.length === 0 ? h('p', { class: 'hint', text: emptyText() }) : '');
  shownCount.textContent = shown.length < entities.length ? `${shown.length} of ${entities.length} shown` : '';
  // Ticked entities are included in a run even when the search hides them, so say how many there are.
  const hidden = selected.size - shown.filter(e => selected.has(e.id)).length;
  hiddenTicks.textContent = hidden > 0 ? `${hidden} ticked but hidden by the search` : '';
  untickHidden.hidden = hidden === 0;
  runButton.textContent = selected.size > 0 ? `Make 3D models (${selected.size} ticked)` : 'Make 3D models';
  const whole = shown.filter(e => e.parts.length === 0);
  selectAll.checked = whole.length > 0 && whole.every(e => selected.has(e.id));
  runButton.disabled = running || entities.length === 0;
  tbody.replaceChildren(...shown.map(renderRow));
}

function renderRow(entity: ModelEntityView): HTMLElement {
  const tick = h('input', { attrs: { type: 'checkbox', 'aria-label': `Select ${entity.name}` } });
  tick.checked = selected.has(entity.id);
  tick.addEventListener('change', () => { if (tick.checked) { selected.add(entity.id); } else { selected.delete(entity.id); } render(); });
  return h('tr', {},
    h('td', { class: 'select-cell' }, tick),
    h('td', { class: 'entity-cell' },
      h('strong', { text: entity.name }),
      h('div', { class: 'hint', text: entity.visualType ?? '' }),
      entity.parts.length > 0 ? h('div', { class: 'hint', text: `Made of its parts: ${entity.parts.join(', ')}. Tick it only if it needs a model of its own, such as a body.` }) : null,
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
