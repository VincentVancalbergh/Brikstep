/**
 * The Texturing tab, running inside its webview: choose an entity, a 3D model and a reference
 * picture, then let the custom ComfyUI workflow paint new textures. Results are listed below.
 * Everything is kept by the extension; this page shows it and sends the user's choices.
 */

import { connect, h, statusLine } from './common';
import type { TexturingToWebview, TexturingFromWebview, TexturingFile } from '../shared/messages';

const send = connect<TexturingToWebview, TexturingFromWebview>(onMessage);
const app = document.getElementById('app')!;

const status = statusLine();
const documentLabel = h('span', { class: 'hint' });
const workflowLine = h('div');
const entitySelect = h('select', { class: 'inline', attrs: { 'aria-label': 'Entity' } });
const meshSelect = h('select', { class: 'inline', attrs: { 'aria-label': '3D model' } });
const imageSelect = h('select', { class: 'inline', attrs: { 'aria-label': 'Reference picture' } });
const preview = h('div', { class: 'thumbs' });
const countInput = h('input', { class: 'inline', attrs: { type: 'number', min: '1', max: '4', value: '1', 'aria-label': 'Options', style: 'width: 4em' } });
const runButton = h('button', { text: 'Texture', on: { click: () => send({ type: 'run', count: Number(countInput.value) || 1 }) } });
const results = h('div');

entitySelect.addEventListener('change', () => send({ type: 'selectEntity', entityId: entitySelect.value }));
meshSelect.addEventListener('change', () => send({ type: 'selectMesh', path: meshSelect.value }));
imageSelect.addEventListener('change', () => send({ type: 'selectImage', path: imageSelect.value }));

const row = (label: string, ...controls: (Node | string)[]) =>
  h('div', { class: 'ai-row' }, h('span', { text: label }), ...controls);

app.append(h('main', { class: 'page' },
  h('h1', { text: 'Texturing' }),
  h('div', { class: 'hint', text: 'Gives a 3D model new textures painted from a reference picture, using a workflow you made in ComfyUI.' }),
  h('div', { class: 'toolbar' },
    documentLabel,
    h('button', { class: 'link', text: 'change…', on: { click: () => send({ type: 'chooseDocument' }) } })),
  workflowLine,
  h('h2', { text: 'What to texture' }),
  row('Entity', entitySelect, h('span', { class: 'hint', text: 'Results are saved in its assets folder.' })),
  row('3D model', meshSelect, h('button', { class: 'link', text: 'Choose file…', on: { click: () => send({ type: 'chooseMeshFile' }) } })),
  row('Reference picture', imageSelect, h('button', { class: 'link', text: 'Choose file…', on: { click: () => send({ type: 'chooseImageFile' }) } })),
  preview,
  h('div', { class: 'toolbar' }, h('label', { text: 'Options ' }, countInput), runButton),
  h('div', { class: 'hint', text: 'Each option is one run of the workflow with a new seed. Texturing can take many minutes per option.' }),
  status.el,
  h('h2', { text: 'Results' }),
  results,
));
send({ type: 'ready' });

function onMessage(message: TexturingToWebview): void {
  if (message.type === 'status') { status.show(message.status); return; }
  render(message);
}

function options(select: HTMLSelectElement, files: { value: string; label: string }[], current: string, empty: string): void {
  select.replaceChildren(...(files.length ? files : [{ value: '', label: empty }]).map(f => h('option', { text: f.label, attrs: { value: f.value } })));
  select.value = current;
}

function render(state: Extract<TexturingToWebview, { type: 'state' }>): void {
  documentLabel.textContent = state.documentName ? `Design document: ${state.documentName}` : 'No design document is open.';

  // The workflow: Brikstep has none built in for texturing, so one must be chosen.
  const chooseLink = h('button', { class: 'link', text: state.workflow.path ? 'Choose another workflow…' : 'Choose a workflow…',
    title: 'Choose a ComfyUI workflow saved with Workflow > Export (API). Title its Load 3D node "Brikstep mesh" and its Load Image node "Brikstep image".',
    on: { click: () => send({ type: 'chooseWorkflow' }) } });
  workflowLine.replaceChildren(
    state.workflow.path
      ? h('div', { class: state.workflow.problem ? 'hint error-text' : 'hint' },
          state.workflow.problem ?? `Workflow: ${state.workflow.path}`, ' ', chooseLink)
      : h('div', { class: 'hint error-text' },
          'No texturing workflow is chosen yet. Make one in ComfyUI (for example from the UltraTex template), title its Load 3D node "Brikstep mesh" and its Load Image node "Brikstep image", save it with Workflow > Export (API), then ',
          chooseLink));

  options(entitySelect, [...state.entities.map(e => ({ value: e.id, label: e.name })), { value: '', label: '(no entity)' }], state.entityId, '(no entity)');
  options(meshSelect, state.meshes.map(f => ({ value: f.path, label: f.label })), state.mesh, 'No 3D model yet: choose a file');
  options(imageSelect, state.images.map(f => ({ value: f.path, label: f.label })), state.image, 'No picture yet: choose a file');
  preview.replaceChildren(...(state.imageUri ? [h('div', { class: 'thumb' }, h('img', { attrs: { src: state.imageUri, alt: 'Reference picture' } }))] : []));

  runButton.disabled = state.running || !state.mesh || !state.image || !state.workflow.path || !!state.workflow.problem;
  results.replaceChildren(...(state.results.length === 0
    ? [h('div', { class: 'hint', text: 'No textured models yet.' })]
    : state.results.map((file: TexturingFile) => h('div', { class: 'toolbar' },
        h('span', { text: file.label }),
        h('button', { class: 'link', text: 'Open', title: "Open in the computer's 3D viewer", on: { click: () => send({ type: 'openFile', path: file.path }) } }),
        h('button', { class: 'link', text: 'Show in folder', on: { click: () => send({ type: 'revealFile', path: file.path }) } }),
        h('button', { class: 'link', text: 'Texture this one again', on: { click: () => send({ type: 'selectMesh', path: file.path }) } })))));
}
