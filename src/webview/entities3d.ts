/**
 * The 3D Entities tab, running inside its webview.
 *
 * A table with one row per 3D entity: the picture its model is made from, and the models made so
 * far. The user ticks entities and presses "Make 3D models"; clicking a model's preview chooses it.
 * The previews show each model from the front, both sides and the back.
 */

import { connect, h, statusLine } from './common';
import type { Entities3dFromWebview, Entities3dToWebview, ModelEntityView, ModelView } from '../shared/messages';

const send = connect<Entities3dToWebview, Entities3dFromWebview>(onMessage);
const app = document.getElementById('app')!;

/** The entities the user ticked. Kept here, so ticks survive the redraws after each result. */
const selected = new Set<string>();
let entities: ModelEntityView[] = [];
let running = false;

// ----- Page skeleton (built once) -----

const status = statusLine();
const documentLabel = h('span', { class: 'hint' });
const countInput = h('input', { class: 'inline', attrs: { type: 'number', min: '1', max: '8', value: '2', 'aria-label': 'Models per entity', style: 'width: 4em' } });
const facesInput = h('input', { class: 'inline', attrs: { type: 'number', min: '500', max: '1000000', step: '500', value: '50000', 'aria-label': 'Faces per model', style: 'width: 7em' } });
const useConcept = h('input', { attrs: { type: 'checkbox' }, on: { change: () => send({ type: 'useConcept', value: useConcept.checked }) } });
const runButton = h('button', { text: 'Make 3D models', on: { click: () =>
  send({ type: 'run', entityIds: [...selected], count: Number(countInput.value), faces: facesInput.value.trim() ? Number(facesInput.value) : NaN }) } });
/** Ticks every entity, except those made of parts: their parts each get a model instead. */
const selectAll = h('input', { attrs: { type: 'checkbox', 'aria-label': 'Select all entities that are not made of parts' } });
selectAll.addEventListener('change', () => {
  const on = selectAll.checked;
  selected.clear();
  if (on) { entities.filter(e => e.parts.length === 0).forEach(e => selected.add(e.id)); }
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
  emptyMessage,
  table,
));
send({ type: 'ready' });

// ----- Messages -----

function onMessage(message: Entities3dToWebview): void {
  switch (message.type) {
    case 'state':
      entities = message.entities;
      running = message.running;
      useConcept.checked = message.useConcept;
      documentLabel.textContent = `Design document: ${message.documentName}`;
      // Forget ticks of entities that no longer exist or are no longer 3D.
      for (const id of [...selected]) { if (!entities.some(e => e.id === id)) { selected.delete(id); } }
      render('There are no entities of a 3D type. Set the Type of an entity to 3D, Composite 3D or Cloth in the Game Design tab first.');
      break;
    case 'noDocument':
      entities = [];
      documentLabel.textContent = message.message;
      render('');
      break;
    case 'status':
      status.show(message.status);
      break;
  }
}

// ----- Drawing the table -----

function render(whenEmpty = ''): void {
  table.hidden = entities.length === 0;
  emptyMessage.replaceChildren(entities.length === 0 && whenEmpty ? h('p', { class: 'hint', text: whenEmpty }) : '');
  const whole = entities.filter(e => e.parts.length === 0);
  selectAll.checked = whole.length > 0 && whole.every(e => selected.has(e.id));
  runButton.disabled = running || entities.length === 0;
  tbody.replaceChildren(...entities.map(renderRow));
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
