/**
 * The 3D to cloth tab, running inside its webview: choose a Cloth entity, its 3D model and the
 * body it hangs on, then let Blender make a single-layer cloth mesh. Results are listed below.
 * Everything is kept by the extension; this page shows it and sends the user's choices.
 */

import { connect, h, statusLine } from './common';
import type { ClothToWebview, ClothFromWebview, ClothFile } from '../shared/messages';
import { KEEP_CHOICES, PIN_CHOICES } from '../pipeline/cloth';

const send = connect<ClothToWebview, ClothFromWebview>(onMessage);
const app = document.getElementById('app')!;

const status = statusLine();
const documentLabel = h('span', { class: 'hint' });
const blenderLine = h('div');
const entitySelect = h('select', { class: 'inline', attrs: { 'aria-label': 'Entity' } });
const meshSelect = h('select', { class: 'inline', attrs: { 'aria-label': '3D model' } });
const bodySelect = h('select', { class: 'inline', attrs: { 'aria-label': 'Body' } });
const keepSelect = h('select', { class: 'inline', attrs: { 'aria-label': 'Keep' } },
  ...KEEP_CHOICES.map(c => h('option', { text: c.label, attrs: { value: c.value } })));
const pinSelect = h('select', { class: 'inline', attrs: { 'aria-label': 'Pin' } },
  ...PIN_CHOICES.map(c => h('option', { text: c.label, attrs: { value: c.value } })));
const keepHint = h('span', { class: 'hint' });
const pinHint = h('span', { class: 'hint' });
const facesInput = h('input', { class: 'inline', attrs: { type: 'number', min: '100', max: '50000', step: '100', 'aria-label': 'Faces', style: 'width: 6em' } });
const runButton = h('button', { text: 'Make cloth mesh', on: { click: () => send({ type: 'run' }) } });
const results = h('div');

entitySelect.addEventListener('change', () => send({ type: 'selectEntity', entityId: entitySelect.value }));
meshSelect.addEventListener('change', () => send({ type: 'selectMesh', path: meshSelect.value }));
bodySelect.addEventListener('change', () => send({ type: 'selectBody', path: bodySelect.value }));
const sendOptions = () => send({ type: 'setOptions', keep: keepSelect.value, pin: pinSelect.value, faces: Number(facesInput.value) || 2000 });
keepSelect.addEventListener('change', sendOptions);
pinSelect.addEventListener('change', sendOptions);
facesInput.addEventListener('change', sendOptions);

const row = (label: string, ...controls: (Node | string)[]) =>
  h('div', { class: 'ai-row' }, h('span', { text: label }), ...controls);

app.append(h('main', { class: 'page' },
  h('h1', { text: '3D to cloth' }),
  h('div', { class: 'hint', text: 'Turns a generated 3D model of a piece of cloth (which has an outside and an inside, like every generated model) into a single-layer mesh with even faces, for cloth physics in the engine. Blender does the work, without opening its window.' }),
  h('div', { class: 'toolbar' },
    documentLabel,
    h('button', { class: 'link', text: 'change…', on: { click: () => send({ type: 'chooseDocument' }) } })),
  blenderLine,
  h('h2', { text: 'What to convert' }),
  row('Entity', entitySelect, h('span', { class: 'hint', text: 'Results are saved in its assets folder.' })),
  row('3D model', meshSelect, h('button', { class: 'link', text: 'Choose file…', on: { click: () => send({ type: 'chooseMeshFile' }) } })),
  row('Body', bodySelect, h('button', { class: 'link', text: 'Choose file…', on: { click: () => send({ type: 'chooseBodyFile' }) } })),
  h('div', { class: 'hint', text: 'The body is the model the cloth hangs on: a model of the entity the cloth is a part of. It is only used to decide which side is the outside and where to pin; it is not in the result.' }),
  h('h2', { text: 'Options' }),
  row('Keep', keepSelect, keepHint),
  row('Pin', pinSelect, pinHint),
  row('Faces', facesInput, h('span', { class: 'hint', text: 'About this many faces in the result: more gives finer folds but a slower simulation.' })),
  h('div', { class: 'toolbar' }, runButton),
  status.el,
  h('h2', { text: 'Results' }),
  h('div', { class: 'hint', text: 'Each result is a .glb with the pinned vertices in white in its vertex colours (black is free), and a .blend next to it with a "pin" vertex group. Link the one you want to the entity: the implementation plan and the Texturing tab then use it.' }),
  results,
));
send({ type: 'ready' });

function onMessage(message: ClothToWebview): void {
  if (message.type === 'status') { status.show(message.status); return; }
  render(message);
}

function options(select: HTMLSelectElement, files: { value: string; label: string }[], current: string, empty: string): void {
  select.replaceChildren(...(files.length ? files : [{ value: '', label: empty }]).map(f => h('option', { text: f.label, attrs: { value: f.value } })));
  select.value = current;
}

function render(state: Extract<ClothToWebview, { type: 'state' }>): void {
  documentLabel.textContent = state.documentName ? `Design document: ${state.documentName}` : 'No design document is open.';

  const chooseLink = h('button', { class: 'link', text: 'Choose the Blender program…', on: { click: () => send({ type: 'chooseBlender' }) } });
  blenderLine.replaceChildren(state.blender.path
    ? h('div', { class: 'hint' }, `Blender: ${state.blender.path} `, chooseLink)
    : h('div', { class: 'hint error-text' }, `${state.blender.problem ?? 'Blender was not found.'} `, chooseLink));

  options(entitySelect, [...state.entities.map(e => ({ value: e.id, label: `${e.name} (${e.visualType})` })), { value: '', label: '(no entity)' }], state.entityId, '(no entity)');
  options(meshSelect, state.meshes.map(f => ({ value: f.path, label: f.label })), state.mesh, 'No 3D model yet: choose a file');
  options(bodySelect, [{ value: '', label: '(no body)' }, ...state.bodies.map(f => ({ value: f.path, label: f.label }))], state.body, '(no body)');
  keepSelect.value = state.keep;
  pinSelect.value = state.pin;
  keepHint.textContent = KEEP_CHOICES.find(c => c.value === state.keep)?.hint ?? '';
  pinHint.textContent = PIN_CHOICES.find(c => c.value === state.pin)?.hint ?? '';
  if (document.activeElement !== facesInput) { facesInput.value = String(state.faces); }

  runButton.disabled = state.running || !state.mesh || !state.blender.path || (state.pin === 'body' && !state.body);
  runButton.title = state.pin === 'body' && !state.body ? 'Choose a body model, or pin the top edge.' : '';
  results.replaceChildren(...(state.results.length === 0
    ? [h('div', { class: 'hint', text: 'No cloth meshes yet.' })]
    : state.results.map((file: ClothFile) => h('div', { class: 'toolbar' },
        h('span', { text: file.label }),
        h('button', { class: 'link', text: 'Open', title: "Open in the computer's 3D viewer", on: { click: () => send({ type: 'openFile', path: file.path }) } }),
        h('button', { class: 'link', text: 'Show in folder', on: { click: () => send({ type: 'revealFile', path: file.path }) } }),
        file.linked
          ? h('span', { class: 'hint', text: 'linked to the entity' })
          : h('button', { class: 'link', text: 'Link to the entity', attrs: state.entityId ? {} : { disabled: '' },
              on: { click: () => send({ type: 'link', path: file.path }) } })))));
}
