/**
 * The Concept art tab, running inside its webview.
 *
 * It shows a table: one row per entity, one column per pipeline step. The user ticks entities,
 * then presses a step's "Run" button to generate options for all ticked entities at once. The user
 * chooses an option of each step (the chosen one has a border); the next step uses it. Clicking a
 * picture shows it large. An entity's description can be edited in its row.
 * The crop step is manual: a dialog shows the chosen concept image and the user drags a rectangle.
 *
 * All results live in the design document; this page only shows them and sends the user's actions.
 */

import { connect, h, statusLine } from './common';
import type { ConceptToWebview, ConceptFromWebview, ConceptEntityView, ConceptStepId, ImageChoice } from '../shared/messages';
import type { CropArea } from '../model/designDocument';

const send = connect<ConceptToWebview, ConceptFromWebview>(onMessage);
const app = document.getElementById('app')!;

/** The entities the user ticked. Kept here, so ticks survive the redraws after each result. */
const selected = new Set<string>();
let entities: ConceptEntityView[] = [];
let running = false;

const STEPS: { id: ConceptStepId | 'crop'; label: string; hint: string }[] = [
  { id: 'prompts', label: '1. Prompt', hint: 'A text model writes an image prompt from the description. Click a prompt to copy it into the box, where you can edit it. You can also type your own prompt there.' },
  { id: 'conceptImages', label: '2. Concept art', hint: 'FLUX (in ComfyUI) draws concept art from the text in the prompt box. Click an image to see it large.' },
  { id: 'crop', label: '3. Crop', hint: 'Select the figure in the chosen concept image.' },
  { id: 'tPoses', label: '4. T-pose', hint: 'Qwen-Image-Edit (in ComfyUI) redraws the cropped figure in a T-pose. This takes a few minutes per image.' },
];

// ----- Page skeleton (built once) -----

const status = statusLine();
const documentLabel = h('span', { class: 'hint' });
const countInput = h('input', { class: 'inline', attrs: { type: 'number', min: '1', max: '8', value: '2', 'aria-label': 'Options per entity', style: 'width: 4em' } });
const selectAll = h('input', { attrs: { type: 'checkbox', 'aria-label': 'Select all entities' } });
selectAll.addEventListener('change', () => {
  entities.forEach(e => (selectAll.checked ? selected.add(e.id) : selected.delete(e.id)));
  render();
});
const runButtons = new Map<ConceptStepId, HTMLButtonElement>();
const tbody = h('tbody');
const emptyMessage = h('div');

const headerRow = h('tr', {}, h('th', {}, selectAll), h('th', { text: 'Entity' }),
  ...STEPS.map(step => {
    const cell = h('th', { title: step.hint }, step.label);
    if (step.id !== 'crop') {
      const id = step.id;
      const button = h('button', { class: 'secondary', text: 'Run', title: `Run this step for the ticked entities`,
        on: { click: () => send({ type: 'run', step: id, entityIds: [...selected], count: Number(countInput.value) || 1 }) } });
      runButtons.set(id, button);
      cell.append(' ', button);
    }
    return cell;
  }));

const table = h('table', { class: 'pipeline' }, h('thead', {}, headerRow), tbody);

app.append(h('main', { class: 'page' },
  h('h1', { text: 'Concept art' }),
  h('div', { class: 'toolbar' },
    documentLabel,
    h('button', { class: 'link', text: 'change…', on: { click: () => send({ type: 'chooseDocument' }) } }),
    h('span', { class: 'spacer' }),
    h('label', { text: 'Options per entity ' }, countInput),
    h('button', { class: 'secondary', text: 'Edit entities in Game Design', on: { click: () => send({ type: 'openGameDesign' }) } }),
  ),
  h('div', { class: 'hint', text: 'Tick entities, then press Run on a step. Each result is saved to the design document as soon as it is ready, so cancelling keeps what is finished.' }),
  status.el,
  emptyMessage,
  table,
));
send({ type: 'ready' });

// ----- Messages -----

function onMessage(message: ConceptToWebview): void {
  switch (message.type) {
    case 'state':
      entities = message.entities;
      running = message.running;
      documentLabel.textContent = `Design document: ${message.documentName}`;
      // Forget ticks of entities that no longer exist.
      for (const id of [...selected]) { if (!entities.some(e => e.id === id)) { selected.delete(id); } }
      render();
      break;
    case 'noDocument':
      entities = [];
      documentLabel.textContent = message.message;
      render();
      break;
    case 'status':
      status.show(message.status);
      break;
  }
}

// ----- Drawing the table -----

/** True while a mouse button is down, and whether a redraw is waiting for it to be released. */
let pressing = false;
let redrawLater = false;
// Redrawing between pressing and releasing the mouse would replace the button under it, and the click
// would be lost. That happens when a click also ends (and saves) the editing of a text.
document.addEventListener('pointerdown', () => { pressing = true; }, true);
for (const event of ['pointerup', 'pointercancel']) {
  document.addEventListener(event, () => setTimeout(() => {   // setTimeout: after the click itself
    pressing = false;
    if (redrawLater) { render(); }
  }), true);
}

// Leaving a text box shows what changed while the user was typing in it.
tbody.addEventListener('focusout', () => setTimeout(() => { if (redrawLater) { render(); } }));

/** Redraws the table rows. Skipped while a text is being edited, so the text being typed survives. */
function render(): void {
  if (pressing) { redrawLater = true; return; }
  // Leaving the text box redraws (see below).
  if (tbody.contains(document.activeElement) && document.activeElement instanceof HTMLTextAreaElement) { redrawLater = true; return; }
  redrawLater = false;
  table.hidden = entities.length === 0;
  emptyMessage.replaceChildren(entities.length === 0 ? h('p', { class: 'hint', text: 'There are no entities. Add them in the Game Design tab first.' }) : '');
  selectAll.checked = entities.length > 0 && entities.every(e => selected.has(e.id));
  for (const [, button] of runButtons) { button.disabled = running; }
  tbody.replaceChildren(...entities.map(renderRow));
}

function renderRow(entity: ConceptEntityView): HTMLElement {
  const tick = h('input', { attrs: { type: 'checkbox', 'aria-label': `Select ${entity.name}` } });
  tick.checked = selected.has(entity.id);
  tick.addEventListener('change', () => { if (tick.checked) { selected.add(entity.id); } else { selected.delete(entity.id); } render(); });
  return h('tr', {},
    h('td', { class: 'select-cell' }, tick),
    h('td', { class: 'entity-cell' },
      h('strong', { text: entity.name }),
      entity.visualType ? h('div', { class: 'hint', text: entity.visualType }) : null,
      renderDescription(entity)),
    h('td', {}, renderPrompts(entity)),
    h('td', {}, renderImages(entity, 'conceptImages', entity.conceptImages)),
    h('td', {}, renderCrop(entity)),
    h('td', {}, renderImages(entity, 'tPoses', entity.tPoses)),
  );
}

/** Replaces `shown` by a text box. Leaving the box saves, and so does Ctrl+Enter; Escape cancels. */
function editText(shown: HTMLElement, value: string, label: string, save: (text: string) => void): void {
  const editor = h('textarea', { attrs: { rows: '6', 'aria-label': label } });
  editor.value = value;
  let done = false;
  const finish = (keep: boolean) => {
    if (done) { return; }
    done = true;
    if (keep && editor.value.trim() !== value.trim()) { save(editor.value); }
    editor.replaceWith(shown);
    render();   // shows what changed elsewhere in the meantime
  };
  editor.addEventListener('keydown', e => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); finish(true); }
    if (e.key === 'Escape') { finish(false); }
  });
  editor.addEventListener('blur', () => finish(true));
  shown.replaceWith(editor);
  editor.focus();
}

/** The entity's description, which can be edited here so the user need not look it up in the Game Design tab. */
function renderDescription(entity: ConceptEntityView): HTMLElement {
  const text = entity.description;
  const button = h('button', { class: `description${text ? '' : ' empty'}`, title: 'Click to edit the description. Ctrl+Enter saves, Escape cancels',
    text: !text ? 'Add a description…' : text.length > 120 ? `${text.slice(0, 120)}…` : text });
  button.addEventListener('click', () => editText(button, text, `Description of ${entity.name}`, value => {
    entity.description = value.trim();   // shown at once; the document follows
    send({ type: 'editDescription', entityId: entity.id, value });
  }));
  return button;
}

/** Explains why a step cannot run yet for this entity, or says there are no options yet. */
function waiting(entity: ConceptEntityView, step: ConceptStepId): HTMLElement {
  return h('div', { class: 'waiting', text: entity.notReady[step] ?? 'Not run yet' });
}

/** The prompt options, and under them the box with the prompt that is used, which can always be edited. */
function renderPrompts(entity: ConceptEntityView): HTMLElement {
  const chosen = entity.prompts.find(p => p.chosen);
  const edited = entity.prompt !== '' && entity.prompt !== chosen?.value;
  const options = entity.prompts.map((prompt, index) => {
    const option = h('button', { class: `prompt-option${prompt.chosen ? ' chosen' : ''}`, text: prompt.value,
      title: `${prompt.linked ? `From the linked file ${prompt.linked}. ` : ''}Click to copy it into the box below` });
    if (prompt.linked) { option.prepend(h('span', { class: 'linked-badge', text: 'linked' }), ' '); }
    // Clicking the chosen prompt again brings back its text after editing.
    option.addEventListener('click', () => { if (!prompt.chosen || edited) { send({ type: 'choose', entityId: entity.id, step: 'prompts', index }); } });
    if (!prompt.chosen) { return option; }
    return h('div', {}, option, h('button', { class: 'link small', text: 'Unselect', on: { click: () => send({ type: 'unchoose', entityId: entity.id, step: 'prompts', index }) } }));
  });
  const box = h('textarea', { class: 'prompt-box', attrs: { rows: '5', 'aria-label': `Prompt of ${entity.name}`,
    placeholder: entity.prompts.length > 0 ? 'Click a prompt above, or type your own.' : 'Type a prompt, or press Run to have one written.' } });
  box.value = entity.prompt;
  box.addEventListener('change', () => {
    entity.prompt = box.value.trim();   // shown at once; the document follows
    send({ type: 'editPrompt', entityId: entity.id, value: box.value });
  });
  return h('div', {}, ...options, box,
    edited && chosen ? h('div', { class: 'hint', text: 'Edited: this text is used, not the prompt chosen above.' }) : null);
}

function renderImages(entity: ConceptEntityView, step: 'conceptImages' | 'tPoses', images: ImageChoice[]): HTMLElement {
  if (images.length === 0) { return waiting(entity, step); }
  return h('div', { class: 'thumbs' }, ...images.map((image, index) => {
    const img = h('img', { attrs: { src: image.uri, alt: `${entity.name} option ${index + 1}` } });
    return h('div', { class: 'thumb-option' },
      h('button', { class: `thumb${image.chosen ? ' chosen' : ''}`, title: `${image.linked ? `Linked file: ${image.linked}\n` : ''}${image.value}\nClick to see it large`,
        on: { click: () => openImage(entity, step, images, index) } },
        img, image.linked ? h('span', { class: 'linked-badge', text: 'linked' }) : null),
      chooseButton(entity, step, image, index, img, 'link small'));
  }));
}

/** The button that chooses a picture, or unselects the chosen one. `img` shows that picture. */
function chooseButton(entity: ConceptEntityView, step: 'conceptImages' | 'tPoses', image: ImageChoice, index: number, img: HTMLImageElement, look: string): HTMLButtonElement {
  return h('button', { class: look, text: image.chosen ? 'Unselect' : 'Choose',
    title: image.chosen ? (step === 'conceptImages' ? 'Continue without this picture; its crop is removed too' : 'Continue without this picture') : 'Continue with this picture',
    on: { click: () => {
      if (image.chosen) { send({ type: 'unchoose', entityId: entity.id, step, index }); return; }
      // The image's size goes along, so a linked Cropped Concept can be used whole without cropping.
      const imageSize = img.naturalWidth > 0 ? { width: img.naturalWidth, height: img.naturalHeight } : undefined;
      send({ type: 'choose', entityId: entity.id, step, index, imageSize });
    } } });
}

/** Shows a picture large, with buttons to go through the entity's other options and to choose it. */
function openImage(entity: ConceptEntityView, step: 'conceptImages' | 'tPoses', images: ImageChoice[], index: number): void {
  const image = images[index];
  const img = h('img', { attrs: { src: image.uri, alt: `${entity.name} option ${index + 1}` } });
  const opener = document.activeElement;
  const close = () => {
    document.removeEventListener('keydown', onKey);
    overlay.remove();
    if (opener instanceof HTMLElement && opener.isConnected) { opener.focus(); }
  };
  const go = (by: number) => {
    const next = index + by;
    if (next < 0 || next >= images.length) { return; }
    close();
    openImage(entity, step, images, next);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { close(); }
    if (e.key === 'ArrowLeft') { go(-1); }
    if (e.key === 'ArrowRight') { go(1); }
  };
  document.addEventListener('keydown', onKey);
  const choose = chooseButton(entity, step, image, index, img, '');
  choose.addEventListener('click', close);
  const closeButton = h('button', { class: 'secondary', text: 'Close', on: { click: close } });
  const arrow = (text: string, by: number) => {
    const button = h('button', { class: 'secondary', text, on: { click: () => go(by) } });
    button.disabled = !images[index + by];
    return button;
  };
  const overlay = h('div', { class: 'overlay', on: { click: e => { if (e.target === overlay) { close(); } } } },
    h('div', { class: 'dialog', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': `${entity.name}, option ${index + 1}` } },
      h('h3', { text: `${entity.name}, option ${index + 1} of ${images.length}${image.chosen ? ' (chosen)' : ''}` }),
      h('div', { class: 'large-image' }, img),
      h('div', { class: 'hint', text: image.linked ?? image.value }),
      h('div', { class: 'toolbar' }, arrow('Previous', -1), arrow('Next', 1), h('span', { class: 'spacer' }), closeButton, choose)));
  document.body.append(overlay);
  closeButton.focus();
}

function renderCrop(entity: ConceptEntityView): HTMLElement {
  const chosen = entity.conceptImages.find(i => i.chosen);
  if (!chosen) { return h('div', { class: 'waiting', text: 'Choose a concept image first' }); }
  const button = h('button', { class: 'secondary', text: entity.crop ? 'Change crop' : 'Crop…', on: { click: () => openCropDialog(entity, chosen) } });
  if (!entity.crop) { return button; }
  const c = entity.crop;
  return h('div', {}, cropPreview(chosen.uri, c), h('div', { class: 'hint', text: `${c.width}×${c.height} at ${c.x}, ${c.y}` }), button);
}

/** Shows only the cropped part of the image, scaled to fit 96×128 pixels, using a canvas. */
function cropPreview(uri: string, crop: CropArea): HTMLElement {
  const scale = Math.min(96 / crop.width, 128 / crop.height);
  const canvas = h('canvas', { class: 'crop-preview' });
  canvas.width = Math.round(crop.width * scale);
  canvas.height = Math.round(crop.height * scale);
  const img = new Image();
  img.onload = () => canvas.getContext('2d')?.drawImage(img, crop.x, crop.y, crop.width, crop.height, 0, 0, canvas.width, canvas.height);
  img.src = uri;
  return canvas;
}

// ----- Crop dialog -----

/**
 * Shows the image large; the user drags a rectangle around the figure. The rectangle is drawn in
 * screen pixels and converted to image pixels when saved, because the image is shown scaled down.
 */
function openCropDialog(entity: ConceptEntityView, image: ImageChoice): void {
  const img = h('img', { attrs: { src: image.uri, alt: entity.name, draggable: 'false' } });
  const box = h('div', { class: 'crop-box' });
  box.hidden = true;
  const stage = h('div', { class: 'crop-stage' }, img, box);
  const info = h('span', { class: 'hint', text: 'Drag a rectangle around the figure.' });
  const save = h('button', { text: 'Save crop' });
  save.disabled = true;
  const overlay = h('div', { class: 'overlay' }, h('div', { class: 'dialog' },
    h('h3', { text: `Crop ${entity.name}` }),
    stage,
    h('div', { class: 'toolbar' }, info, h('span', { class: 'spacer' }),
      h('button', { class: 'secondary', text: 'Whole image', title: 'Use the whole image, for a picture that already shows only the figure',
        on: { click: () => { rect = { x: 0, y: 0, width: img.clientWidth, height: img.clientHeight }; draw(); } } }),
      h('button', { class: 'secondary', text: 'Cancel', on: { click: () => overlay.remove() } }), save)));

  /** The rectangle in screen pixels, relative to the image's top-left corner. */
  let rect: { x: number; y: number; width: number; height: number } | undefined;
  let start: { x: number; y: number } | undefined;

  const scale = () => img.naturalWidth / img.clientWidth;  // image pixels per screen pixel
  const draw = () => {
    if (!rect) { box.hidden = true; return; }
    Object.assign(box.style, { left: `${rect.x}px`, top: `${rect.y}px`, width: `${rect.width}px`, height: `${rect.height}px` });
    box.hidden = false;
    const s = scale();
    const w = Math.round(rect.width * s);
    const hgt = Math.round(rect.height * s);
    info.textContent = `${w}×${hgt} pixels`;
    save.disabled = w < 16 || hgt < 16;
  };
  // Show the existing crop when the image has loaded (its size is only known then).
  img.addEventListener('load', () => {
    if (entity.crop) {
      const s = scale();
      rect = { x: entity.crop.x / s, y: entity.crop.y / s, width: entity.crop.width / s, height: entity.crop.height / s };
      draw();
    }
  });
  /** The mouse position relative to the image, kept inside the image. */
  const point = (e: MouseEvent) => {
    const bounds = img.getBoundingClientRect();
    return {
      x: Math.min(Math.max(e.clientX - bounds.left, 0), bounds.width),
      y: Math.min(Math.max(e.clientY - bounds.top, 0), bounds.height),
    };
  };
  stage.addEventListener('mousedown', e => { start = point(e); e.preventDefault(); });
  const onMove = (e: MouseEvent) => {
    if (!start) { return; }
    const p = point(e);
    rect = { x: Math.min(start.x, p.x), y: Math.min(start.y, p.y), width: Math.abs(p.x - start.x), height: Math.abs(p.y - start.y) };
    draw();
  };
  const onUp = () => { start = undefined; };
  window.addEventListener('mousemove', onMove);
  window.addEventListener('mouseup', onUp);
  // Stop listening to the mouse once the dialog is gone.
  new MutationObserver((_, observer) => {
    if (!overlay.isConnected) { window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp); observer.disconnect(); }
  }).observe(document.body, { childList: true });

  save.addEventListener('click', () => {
    if (!rect) { return; }
    const s = scale();
    send({ type: 'setCrop', entityId: entity.id, crop: { x: rect.x * s, y: rect.y * s, width: rect.width * s, height: rect.height * s } });
    overlay.remove();
  });
  document.body.append(overlay);
}
