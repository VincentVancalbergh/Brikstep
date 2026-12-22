/**
 * The Sound Effects tab, running inside its webview.
 *
 * A table with the entity tree and, under each entity, a row per sound effect: its prompt, its
 * length and the sounds made so far, which can be played and chosen. The user ticks sound effects
 * (or an entity, for all of its sound effects) and presses "Write prompts" and then "Make sounds".
 */

import { connect, h, statusLine } from './common';
import { SearchItem, TreeRow, findInTree, treeRows, wantedInside } from '../shared/treeFilter';
import type { SoundEffectRef, SoundEffectView, SoundEffectsFromWebview, SoundEffectsToWebview, SoundEntityView, SoundView } from '../shared/messages';

const send = connect<SoundEffectsToWebview, SoundEffectsFromWebview>(onMessage);
const app = document.getElementById('app')!;

/** The ticked sound effects, by key (see keyOf). Kept here, so ticks survive the redraws after each result. */
const selected = new Set<string>();
let entities: SoundEntityView[] = [];
let views = new Map<string, SoundEntityView>();
let tree: SearchItem[] = [];
/** For every entity with sound effects somewhere inside it: the IDs of the entities that have them. */
let inside = new Map<string, string[]>();
let running = false;

/** One text for "this sound effect of this entity", to keep in a Set. */
function keyOf(entityId: string, name: string): string { return JSON.stringify([entityId, name]); }
function refOf(key: string): SoundEffectRef {
  const [entityId, name] = JSON.parse(key) as [string, string];
  return { entityId, name };
}

// ----- Playing sounds: one player for the whole page, so a redraw does not stop the sound -----

const player = new Audio();
let playing: string | undefined;   // the location of the sound that is playing
for (const event of ['ended', 'pause'] as const) { player.addEventListener(event, () => { playing = undefined; render(); }); }

function togglePlay(sound: SoundView): void {
  if (playing === sound.path) { player.pause(); return; }
  playing = sound.path;
  player.src = sound.uri;
  player.play().catch(error => {
    // Starting another sound also ends up here for the first one; that is not a problem.
    if (playing !== sound.path) { return; }
    playing = undefined;
    status.show({ kind: 'error', message: `The sound cannot be played: ${String(error)}` });
    render();
  });
  render();
}

// ----- Page skeleton (built once) -----

const status = statusLine();
const documentLabel = h('span', { class: 'hint' });
const ticked = (): SoundEffectRef[] => [...selected].map(refOf);
const countInput = h('input', { class: 'inline', attrs: { type: 'number', min: '1', max: '8', value: '3', 'aria-label': 'Sounds per sound effect', style: 'width: 4em' } });
const trim = h('input', { attrs: { type: 'checkbox', checked: '' } });
const promptButton = h('button', { class: 'secondary', text: '1. Write prompts', title: 'A text model describes each ticked sound effect that has no prompt yet',
  on: { click: () => send({ type: 'writePrompts', effects: ticked() }) } });
const runButton = h('button', { text: '2. Make sounds', title: 'Stable Audio (in ComfyUI) makes sounds from the prompts',
  on: { click: () => send({ type: 'run', effects: ticked(), count: Number(countInput.value), trim: trim.checked }) } });
const searchInput = h('input', { class: 'inline', attrs: { type: 'search', placeholder: 'Search entities and sounds', 'aria-label': 'Search entities and sounds', style: 'width: 18em' },
  title: 'Looks in the name, ID, type, description and sound effects of each entity. With several words, all of them must be there.', on: { input: () => render() } });
const withChildren = h('input', { attrs: { type: 'checkbox' }, on: { change: () => render() } });
const withoutSounds = h('input', { attrs: { type: 'checkbox' }, on: { change: () => render() } });
const hiddenTicks = h('span', { class: 'hint' });
const untickHidden = h('button', { class: 'link', text: 'untick them', on: { click: () => {
  const shown = new Set(shownRows().map(r => r.item.id));
  tick([...selected].filter(k => !shown.has(refOf(k).entityId)), false);
} } });
const selectAll = h('input', { attrs: { type: 'checkbox', 'aria-label': 'Select all shown sound effects' } });
selectAll.addEventListener('change', () => tick(shownRows().flatMap(r => tickedBy(r.item.id)), selectAll.checked));
const tbody = h('tbody');
const emptyMessage = h('div');
const table = h('table', { class: 'pipeline' },
  h('thead', {}, h('tr', {}, h('th', {}, selectAll), h('th', { text: 'Sound effect' }), h('th', { text: 'Prompt' }), h('th', { text: 'Sounds' }))),
  tbody);

app.append(h('main', { class: 'page' },
  h('h1', { text: 'Sound Effects' }),
  h('div', { class: 'toolbar' },
    documentLabel,
    h('button', { class: 'link', text: 'change…', on: { click: () => send({ type: 'chooseDocument' }) } }),
    h('span', { class: 'spacer' }),
    h('button', { class: 'secondary', text: 'Edit entities in Game Design', on: { click: () => send({ type: 'openGameDesign' }) } }),
  ),
  h('div', { class: 'toolbar' },
    h('label', { text: 'Sounds per sound effect ' }, countInput),
    h('label', { title: 'So the sound starts at once in the game. Turn it off for sounds that need their silence.' }, trim, ' Cut off silence at the start and end'),
    h('span', { class: 'spacer' }),
    promptButton, runButton,
  ),
  h('div', { class: 'hint', text: 'Tick sound effects, let a text model write their prompts (or type them yourself), then make the sounds, listen and choose one. The sounds are WAV files, saved as soon as each is ready.' }),
  status.el,
  h('div', { class: 'toolbar' }, searchInput,
    h('label', { title: 'Also shows everything inside the found entities, however deep' }, withChildren, ' Show children of found entities'),
    h('label', { title: 'To add sound effects to them' }, withoutSounds, ' Show entities without sound effects'),
    h('span', { class: 'spacer' }), hiddenTicks, untickHidden),
  emptyMessage,
  table,
));
send({ type: 'ready' });

// ----- Messages -----

function onMessage(message: SoundEffectsToWebview): void {
  switch (message.type) {
    case 'state': {
      entities = message.entities;
      views = new Map(entities.map(e => [e.id, e]));
      tree = message.tree;
      inside = wantedInside(tree, new Set(entities.filter(e => e.effects.length > 0).map(e => e.id)));
      running = message.running;
      documentLabel.textContent = `Design document: ${message.documentName}`;
      // Forget ticks of sound effects that no longer exist.
      const keys = new Set(entities.flatMap(effectKeys));
      for (const key of [...selected]) { if (!keys.has(key)) { selected.delete(key); } }
      render();
      break;
    }
    case 'noDocument':
      entities = [];
      views = new Map();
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

// ----- Ticks -----

function effectKeys(entity: SoundEntityView): string[] {
  return entity.effects.map(e => keyOf(entity.id, e.name));
}

/** What the tick box of an entity is for: its own sound effects, or for a group all those inside it. */
function tickedBy(id: string): string[] {
  const own = effectKeys(views.get(id)!);
  return own.length > 0 ? own : keysInside(id);
}

function keysInside(id: string): string[] {
  return (inside.get(id) ?? []).flatMap(i => effectKeys(views.get(i)!));
}

function tick(keys: string[], on: boolean): void {
  for (const key of keys) { if (on) { selected.add(key); } else { selected.delete(key); } }
  render();
}

/** A tick box for these sound effects: ticked, unticked, or a dash when only some of them are ticked. */
function showTick(box: HTMLInputElement, keys: string[]): void {
  const count = keys.filter(k => selected.has(k)).length;
  box.checked = count > 0 && count === keys.length;
  box.indeterminate = count > 0 && count < keys.length;
  box.disabled = keys.length === 0;
}

function tickBox(label: string, keys: string[]): HTMLElement {
  const box = h('input', { attrs: { type: 'checkbox', 'aria-label': label }, on: { change: () => tick(keys, box.checked) } });
  showTick(box, keys);
  return h('td', { class: 'select-cell' }, box);
}

// ----- Drawing the table -----

/** The entities to show: what matches the search, as far as there are sound effects in or below it. */
function shownRows(): TreeRow[] {
  const found = findInTree(tree, searchInput.value, withChildren.checked);
  return treeRows(tree, new Set([...found].filter(id => withoutSounds.checked || views.get(id)!.effects.length > 0 || inside.has(id))));
}

/** True while a mouse button is down, and whether a redraw is waiting for it to be released. */
let pressing = false;
let redrawLater = false;
// Redrawing between pressing and releasing the mouse would replace the button under it, and the click
// would be lost. That happens when a click also ends (and saves) the typing in a prompt.
document.addEventListener('pointerdown', () => { pressing = true; }, true);
for (const event of ['pointerup', 'pointercancel']) {
  document.addEventListener(event, () => setTimeout(() => {   // setTimeout: after the click itself
    pressing = false;
    if (redrawLater) { render(); }
  }), true);
}
// Leaving a text box shows what changed while the user was typing in it.
tbody.addEventListener('focusout', () => setTimeout(() => { if (redrawLater) { render(); } }));

/** Whether the user is typing in the table right now; redrawing would throw away the text. */
function typing(): boolean {
  const active = document.activeElement;
  return tbody.contains(active) && (active instanceof HTMLTextAreaElement || (active instanceof HTMLInputElement && active.type !== 'checkbox'));
}

function render(): void {
  // These are outside the table, so they can always be brought up to date.
  runButton.disabled = promptButton.disabled = running || entities.length === 0;
  if (pressing || typing()) { redrawLater = true; return; }
  redrawLater = false;

  const rows = shownRows();
  const shown = new Set(rows.map(r => r.item.id));
  table.hidden = rows.length === 0;
  emptyMessage.replaceChildren(rows.length > 0 ? '' : h('p', { class: 'hint', text: entities.length === 0 ? 'There are no entities. Add them in the Game Design tab first.'
    : searchInput.value.trim() ? 'No entities with sound effects were found.'
    : 'No entity has sound effects yet. Tick "Show entities without sound effects" to add them here.' }));
  // Ticked sound effects are included in a run even when the search hides them, so say how many there are.
  const hidden = [...selected].filter(k => !shown.has(refOf(k).entityId)).length;
  hiddenTicks.textContent = hidden > 0 ? `${hidden} ticked but hidden` : '';
  untickHidden.hidden = hidden === 0;
  runButton.textContent = selected.size > 0 ? `2. Make sounds (${selected.size} ticked)` : '2. Make sounds';
  showTick(selectAll, [...new Set(rows.flatMap(r => tickedBy(r.item.id)))]);
  tbody.replaceChildren(...rows.flatMap(row => {
    const entity = views.get(row.item.id)!;
    return [renderEntity(row, entity), ...entity.effects.map(effect => renderEffect(row, entity, effect))];
  }));
}

/** A cell indented to its place in the tree, with a guide line for each level around it. */
function treeCell(depth: number, ...content: (Node | null)[]): HTMLTableCellElement {
  const guides = Array.from({ length: depth }, () => h('span', { class: 'tree-guide' }));
  return h('td', { class: 'entity-cell' }, h('div', { class: 'tree-row' }, ...guides, h('div', { class: 'tree-place' }, ...content)));
}

function renderEntity(row: TreeRow, entity: SoundEntityView): HTMLElement {
  const below = keysInside(entity.id);
  const allBelow = below.every(k => selected.has(k));
  const cell = treeCell(row.depth,
    row.hiddenAround.length > 0 ? h('div', { class: 'hint', text: `in ${row.hiddenAround.join(' / ')}` }) : null,
    h('strong', { text: entity.name }),
    entity.effects.length === 0 && below.length > 0 ? h('span', { class: 'hint', text: `  group, sound effects inside: ${below.length}` }) : null,
    h('div', { class: 'hint', text: entity.description.length > 160 ? `${entity.description.slice(0, 160)}…` : entity.description }),
    // Its own tick box is for its own sound effects, so what is inside it gets a separate button.
    entity.effects.length > 0 && below.length > 0
      ? h('button', { class: 'link', text: `${allBelow ? 'Untick' : 'Tick'} the ${below.length} inside it`, on: { click: () => tick(below, !allBelow) } }) : null,
    addEffectButton(entity));
  cell.colSpan = 3;
  return h('tr', { class: 'group-row' }, tickBox(`Select ${entity.name}`, tickedBy(entity.id)), cell);
}

/** A link that turns into a box to type the name of a new sound effect in. */
function addEffectButton(entity: SoundEntityView): HTMLElement {
  const place = h('div', { class: 'add-effect' });
  const open = () => {
    let done = false;
    const finish = (keep: boolean) => {
      if (done) { return; }
      done = true;
      if (keep && box.value.trim()) { send({ type: 'addEffect', entityId: entity.id, name: box.value }); }
      place.replaceChildren(link);
    };
    const box = h('input', { attrs: { type: 'text', placeholder: 'Such as: footsteps', 'aria-label': `New sound effect of ${entity.name}` }, on: {
      blur: () => finish(true),
      keydown: e => { if (e.key === 'Enter') { finish(true); } else if (e.key === 'Escape') { finish(false); } },
    } });
    place.replaceChildren(box);
    box.focus();
  };
  const link = h('button', { class: 'link', text: 'Add sound effect…', on: { click: open } });
  place.append(link);
  return place;
}

function renderEffect(row: TreeRow, entity: SoundEntityView, effect: SoundEffectView): HTMLElement {
  const ref = { entityId: entity.id, name: effect.name };
  const label = `${effect.name} of ${entity.name}`;
  const prompt = h('textarea', { class: 'effect-prompt', attrs: { rows: '3', placeholder: 'What it sounds like. Write it here, or press Write prompts.', 'aria-label': `Prompt for ${label}` } });
  prompt.value = effect.prompt;
  prompt.addEventListener('change', () => {
    effect.prompt = prompt.value;   // shown at once; the document follows
    send({ type: 'editPrompt', ...ref, value: prompt.value });
  });
  const seconds = h('input', { class: 'inline', attrs: { type: 'number', min: '1', max: '60', step: '0.5', value: String(effect.seconds), 'aria-label': `Seconds for ${label}`, style: 'width: 5em' } });
  seconds.addEventListener('change', () => {
    if (!seconds.value) { return; }
    effect.seconds = Number(seconds.value);
    send({ type: 'editSeconds', ...ref, value: effect.seconds });
  });
  return h('tr', {},
    tickBox(`Select ${label}`, [keyOf(entity.id, effect.name)]),
    treeCell(row.depth + 1, h('span', { text: effect.name }),
      effect.listed ? null : h('div', { class: 'hint', text: 'No longer in the entity\'s Sound effects list' })),
    h('td', {}, prompt, h('div', { class: 'effect-seconds' }, h('label', { text: 'Seconds ', title: 'About how long the sound lasts; a short sound such as a hit can end sooner' }, seconds))),
    h('td', {}, effect.sounds.length > 0
      ? h('div', {}, ...effect.sounds.map((sound, i) => renderSound(ref, sound, i, label)))
      : h('div', { class: 'waiting', text: effect.prompt.trim() ? 'Not made yet' : 'Needs a prompt' })));
}

function renderSound(ref: SoundEffectRef, sound: SoundView, index: number, label: string): HTMLElement {
  const name = `Sound ${index + 1}`;
  const isPlaying = playing === sound.path;
  return h('div', { class: `sound-option${sound.chosen ? ' chosen' : ''}`, title: sound.path },
    sound.missing ? h('span', { class: 'waiting', text: 'file not found' })
      : h('button', { class: 'secondary play', text: isPlaying ? '■ Stop' : '▶ Play', attrs: { 'aria-label': `${isPlaying ? 'Stop' : 'Play'} ${name}, ${label}` }, on: { click: () => togglePlay(sound) } }),
    h('span', { text: `${name}${sound.chosen ? ' (chosen)' : ''}` }),
    h('button', { class: 'link', text: sound.chosen ? 'Unselect' : 'Choose', attrs: { 'aria-label': `${sound.chosen ? 'Unselect' : 'Choose'} ${name}, ${label}` },
      on: { click: () => send({ type: 'choose', ...ref, path: sound.path, on: !sound.chosen }) } }),
    sound.missing ? null : h('button', { class: 'link', text: 'Show in folder', on: { click: () => send({ type: 'revealFile', path: sound.path }) } }));
}
