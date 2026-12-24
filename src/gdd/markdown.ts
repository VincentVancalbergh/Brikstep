/**
 * Converts between the game design document's Markdown file and the DesignDocument object.
 *
 *   serializeGdd(doc)  -> Markdown text, with the fixed headings described in the README
 *   parseGdd(text)     -> DesignDocument, or a GddParseError that says what is wrong and on which line
 *
 * The two are each other's opposite: parsing what serializeGdd wrote gives back the same document
 * (the tests in src/test/markdown.test.ts check this).
 *
 * The parser is careful never to lose information. Content it does not understand inside a known
 * section is reported as an error instead of being dropped, and whole sections with unknown
 * headings are kept as raw text and written back at the end. Because the extension never saves a
 * document it could not parse, a manual edit can never be silently thrown away.
 *
 * This file does not import VS Code, so it can be unit tested with plain Node.
 */

import {
  DesignDocument, Level, UiElement, GameEvent, Quest, Entity, Choice, ConceptArtState, CropArea, LinkedFile, GeneratedSound,
  createEmptyDesign, uiFromLists, VISUAL_TYPES, VisualType,
} from '../model/designDocument';
import { uniqueId, wouldLoop } from '../model/tree';
import { GDD_SECTIONS, SimpleField, setField, getField } from '../model/fields';
import { GddParseError } from '../errors';

/** The heading used when the game has no name yet. */
export const UNTITLED = 'Untitled game';

/** Sub-headings under each entity, in the order they are written. */
const ENTITY_HEADINGS = {
  description: 'Description',
  visualHints: 'Visual hints',
  animations: 'Animations',
  soundEffects: 'Sound effects',
  mechanics: 'Mechanics',
  files: 'Files',
  conceptArt: 'Concept art',
  models: '3D models',
  sounds: 'Generated sounds',
};

/**
 * Levels, UI elements, events and quests are written the same way: a "### " heading with ID, Parent and a few
 * more properties, then optional sub-headings, each only written when it has content.
 */
interface PlaceKind<T> {
  /** For error messages: "level", "UI element", "event" or "quest". */
  label: string;
  /** The properties besides ID and Parent, with the field each one is stored in. */
  properties: { name: string; field: keyof T }[];
  /** The optional sub-headings, with the field and what they hold. */
  sections: { heading: string; field: keyof T; kind: 'text' | 'list' | 'pairs' | 'files' }[];
  /**
   * How deeper headings that are not in `sections` are read. By default they are items inside this
   * one (the way older files nested areas). 'never': an error. 'one level': items at the top are
   * only groups with a name, holding the real items, which hold no others (questchains and quests).
   */
  nesting?: 'never' | 'one level';
}

const LEVEL_FORMAT: PlaceKind<Level> = {
  label: 'level',
  properties: [{ name: 'Kind', field: 'kind' }, { name: 'Music', field: 'music' }],
  sections: [
    { heading: 'Description', field: 'description', kind: 'text' },
    { heading: 'Properties', field: 'properties', kind: 'pairs' },
    { heading: 'Files', field: 'files', kind: 'files' },
  ],
};

const UI_FORMAT: PlaceKind<UiElement> = {
  label: 'UI element',
  properties: [{ name: 'Kind', field: 'kind' }],
  sections: [
    { heading: 'Description', field: 'description', kind: 'text' },
    { heading: 'Visual hints', field: 'visualHints', kind: 'list' },
    { heading: 'Properties', field: 'properties', kind: 'pairs' },
    { heading: 'Files', field: 'files', kind: 'files' },
  ],
};

const EVENT_FORMAT: PlaceKind<GameEvent> = {
  label: 'event',
  properties: [{ name: 'Trigger', field: 'trigger' }],
  sections: [],
  nesting: 'never',
};

/** Questchains and quests; a questchain has only its ID, a quest names its questchain as Parent. */
const QUEST_FORMAT: PlaceKind<Quest> = {
  label: 'quest',
  properties: [{ name: 'Available on', field: 'availableOn' }, { name: 'Presented by', field: 'presentedBy' }, { name: 'Ends on', field: 'endsOn' }],
  sections: [
    { heading: 'Start text', field: 'startText', kind: 'text' },
    { heading: 'Progression text', field: 'progressionText', kind: 'text' },
    { heading: 'Objectives', field: 'objectives', kind: 'list' },
    { heading: 'Completion text', field: 'completionText', kind: 'text' },
    { heading: 'Event effects', field: 'eventEffects', kind: 'list' },
    { heading: 'Rewards', field: 'rewards', kind: 'pairs' },
  ],
  nesting: 'one level',
};

/** Sub-headings of an entity's concept art section. */
const CONCEPT_HEADINGS = {
  prompts: 'Prompts',
  conceptImages: 'Concept images',
  crop: 'Crop',
  tPoses: 'T-poses',
};

// ---------------------------------------------------------------------------------------------
// Writing
// ---------------------------------------------------------------------------------------------

/** Turns a design document into Markdown text. */
export function serializeGdd(doc: DesignDocument): string {
  // Each entry of `out` is one line; they are joined with newlines at the end.
  const out: string[] = [];
  out.push(`# ${doc.name.trim() || UNTITLED}`, '');

  for (const section of GDD_SECTIONS) {
    out.push(`## ${section.heading}`, '');
    if (section.field) {
      writeFieldBody(out, getField(doc, section.field.key));
    }
    for (const sub of section.subfields ?? []) {
      out.push(`### ${sub.label}`, '');
      writeFieldBody(out, getField(doc, sub.key));
    }
    if (section.tree === 'ui') {
      doc.ui.forEach(element => writePlace(out, element, UI_FORMAT));
    }
    if (section.tree === 'levels') {
      doc.levels.forEach(level => writePlace(out, level, LEVEL_FORMAT));
    }
    if (section.tree === 'entities') {
      doc.entities.forEach(entity => writeEntity(out, entity));
    }
    if (section.tree === 'events') {
      doc.events.forEach(event => writePlace(out, event, EVENT_FORMAT));
    }
    if (section.tree === 'quests') {
      doc.quests.forEach(quest => writePlace(out, quest, QUEST_FORMAT));
    }
  }

  for (const extra of doc.extraSections ?? []) {
    out.push(extra.trim(), '');
  }

  // Remove trailing blank lines and end the file with exactly one newline.
  while (out.length > 0 && out[out.length - 1] === '') { out.pop(); }
  return out.join('\n') + '\n';
}

/** One level as its own block of Markdown ("### name" and what is under it), used by merge proposals. */
export function serializeLevel(level: Level): string {
  const out: string[] = [];
  writePlace(out, level, LEVEL_FORMAT);
  return trimBlock(out);
}

/** One UI element as its own block of Markdown, used by merge proposals. */
export function serializeUiElement(element: UiElement): string {
  const out: string[] = [];
  writePlace(out, element, UI_FORMAT);
  return trimBlock(out);
}

/** One event as its own block of Markdown, used by merge proposals. */
export function serializeEvent(event: GameEvent): string {
  const out: string[] = [];
  writePlace(out, event, EVENT_FORMAT);
  return trimBlock(out);
}

/** One questchain (without its quests) or quest as its own block of Markdown, used by merge proposals. */
export function serializeQuest(quest: Quest): string {
  const out: string[] = [];
  writePlace(out, quest, QUEST_FORMAT);
  return trimBlock(out);
}

/** One entity as its own block of Markdown, used by merge proposals. */
export function serializeEntity(entity: Entity): string {
  const out: string[] = [];
  writeEntity(out, entity);
  return trimBlock(out);
}

/** Joins the lines of a block without the blank lines at the end. */
function trimBlock(out: string[]): string {
  while (out.length > 0 && out[out.length - 1] === '') { out.pop(); }
  return out.join('\n');
}

/** Reads a block written by serializeLevel (or edited by hand). Throws GddParseError when it is not one level. */
export function parseLevelBlock(text: string): Level {
  const nodes = blockNodes(text, 'level');
  const levels = readPlaces(nodes, LEVEL_FORMAT, false);
  if (levels.length !== 1) { throw new GddParseError('Only one level can be written here; put other levels in their own sections.'); }
  return levels[0];
}

/** Reads a block written by serializeUiElement. Throws GddParseError when it is not one UI element. */
export function parseUiBlock(text: string): UiElement {
  const elements = readPlaces(blockNodes(text, 'UI element'), UI_FORMAT, false);
  if (elements.length !== 1) { throw new GddParseError('Only one UI element can be written here; put other elements in their own sections.'); }
  return elements[0];
}

/** Reads a block written by serializeEvent. Throws GddParseError when it is not one event. */
export function parseEventBlock(text: string): GameEvent {
  return readPlaces(blockNodes(text, 'event'), EVENT_FORMAT, false)[0];
}

/** Reads a block written by serializeQuest. Throws GddParseError when it is not one questchain or quest. */
export function parseQuestBlock(text: string): Quest {
  const quests = readPlaces(blockNodes(text, 'quest'), QUEST_FORMAT, false);
  if (quests.length !== 1) { throw new GddParseError('Only one quest can be written here; put other quests in their own sections.'); }
  return quests[0];
}

/** Reads a block written by serializeEntity (or edited by hand). Throws GddParseError when it is not one entity. */
export function parseEntityBlock(text: string): Entity {
  return readEntity(blockNodes(text, 'entity')[0]);
}

/** The "### " heading of a block, checking that the block is exactly one such heading. */
function blockNodes(text: string, kind: string): Node[] {
  const root = buildTree(text.replace(/\r\n/g, '\n').split('\n'));
  const stray = root.body.find(l => l.text.trim() !== '');
  if (stray) { throw new GddParseError(`Expected the ${kind} to start with a "### name" heading`, stray.line); }
  if (root.children.length !== 1 || root.children[0].level !== 3) {
    throw new GddParseError(`Expected exactly one "### name" heading for the ${kind}`);
  }
  return root.children;
}

/** Writes the body of a simple field: free text, or one bullet per list item. */
function writeFieldBody(out: string[], value: string | string[]): void {
  if (Array.isArray(value)) {
    if (value.length > 0) {
      value.forEach(item => out.push(`- ${oneLine(item)}`));
      out.push('');
    }
  } else if (value.trim()) {
    out.push(escapeText(value.trim()), '');
  }
}

/** Writes one level, UI element, event or quest: its heading, its properties and its sub-sections that have content. */
function writePlace<T extends { id: string; name: string; parentId?: string }>(out: string[], item: T, format: PlaceKind<T>): void {
  out.push(`### ${oneLine(item.name)}`, '');
  out.push(property('ID', item.id));
  if (item.parentId) { out.push(property('Parent', item.parentId)); }
  for (const p of format.properties) {
    const value = item[p.field];
    if (typeof value === 'string' && value) { out.push(property(p.name, value)); }
  }
  out.push('');
  for (const sub of format.sections) {
    const value = item[sub.field] as unknown;
    if (sub.kind === 'text' && typeof value === 'string' && value.trim()) {
      out.push(`#### ${sub.heading}`, '');
      writeFieldBody(out, value);
    } else if (sub.kind === 'list' && Array.isArray(value) && value.length > 0) {
      out.push(`#### ${sub.heading}`, '');
      writeFieldBody(out, value);
    } else if (sub.kind === 'pairs' && value && typeof value === 'object' && Object.keys(value).length > 0) {
      out.push(`#### ${sub.heading}`, '');
      writeFieldBody(out, Object.entries(value).map(([k, v]) => `${k}: ${v}`));
    } else if (sub.kind === 'files' && Array.isArray(value) && value.length > 0) {
      out.push(`#### ${sub.heading}`, '');
      writeFiles(out, value);
    }
  }
}

/**
 * Writes linked files, one bullet each: a Markdown link with the file's name and path, then its
 * type in brackets: `- [Front view](assets/slime/front.png) (Concept)`. Paths with spaces are
 * wrapped in <...>, as Markdown needs; an empty type is left out.
 */
function writeFiles(out: string[], files: LinkedFile[]): void {
  for (const file of files) {
    const name = oneLine(file.name).replace(/[\\[\]]/g, m => `\\${m}`);
    const path = oneLine(file.path);
    const target = /[\s<>()]/.test(path) ? `<${path}>` : path;
    const type = oneLine(file.type).replace(/[()]/g, '');
    out.push(`- [${name}](${target})${type ? ` (${type})` : ''}`);
  }
  out.push('');
}

/** Writes one entity: its heading, its properties and its sub-sections. */
function writeEntity(out: string[], e: Entity): void {
  out.push(`### ${oneLine(e.name)}`, '');
  out.push(property('ID', e.id));
  if (e.parentId) { out.push(property('Parent', e.parentId)); }
  if (e.visualType) { out.push(property('Type', e.visualType)); }
  out.push('');

  out.push(`#### ${ENTITY_HEADINGS.description}`, '');
  writeFieldBody(out, e.description);
  out.push(`#### ${ENTITY_HEADINGS.visualHints}`, '');
  writeFieldBody(out, e.visualHints);
  out.push(`#### ${ENTITY_HEADINGS.animations}`, '');
  writeFieldBody(out, e.animations);
  out.push(`#### ${ENTITY_HEADINGS.soundEffects}`, '');
  writeFieldBody(out, e.soundEffects);
  out.push(`#### ${ENTITY_HEADINGS.mechanics}`, '');
  writeFieldBody(out, Object.entries(e.mechanics).map(([k, v]) => `${k}: ${v}`));
  if (e.files && e.files.length > 0) {
    out.push(`#### ${ENTITY_HEADINGS.files}`, '');
    writeFiles(out, e.files);
  }

  if (e.conceptArt) {
    const c = e.conceptArt;
    out.push(`#### ${ENTITY_HEADINGS.conceptArt}`, '');
    out.push(`##### ${CONCEPT_HEADINGS.prompts}`, '');
    if (c.prompt) { out.push(property('Prompt', c.prompt), ''); }
    writeChoices(out, c.prompts, () => undefined);
    out.push(`##### ${CONCEPT_HEADINGS.conceptImages}`, '');
    writeChoices(out, c.conceptImages, i => `Concept ${i + 1}`);
    out.push(`##### ${CONCEPT_HEADINGS.crop}`, '');
    if (c.crop) {
      out.push(property('Area', `${c.crop.x}, ${c.crop.y}, ${c.crop.width}, ${c.crop.height}`), '');
    }
    out.push(`##### ${CONCEPT_HEADINGS.tPoses}`, '');
    writeChoices(out, c.tPoses, i => `T-pose ${i + 1}`);
  }
  if (e.models && e.models.length > 0) {
    out.push(`#### ${ENTITY_HEADINGS.models}`, '');
    writeChoices(out, e.models, i => `Model ${i + 1}`, true);
  }
  if (e.sounds && e.sounds.length > 0) {
    out.push(`#### ${ENTITY_HEADINGS.sounds}`, '');
    for (const sound of e.sounds) {
      out.push(`##### ${oneLine(sound.name)}`, '');
      if (sound.prompt) { out.push(property('Prompt', sound.prompt)); }
      if (sound.seconds !== undefined) { out.push(property('Seconds', String(sound.seconds))); }
      if (sound.prompt || sound.seconds !== undefined) { out.push(''); }
      writeChoices(out, sound.files, i => `Sound ${i + 1}`, true);
    }
  }
}

/**
 * Writes a checklist. `imageLabel` returns undefined for text options (prompts), or the
 * alt text for image options, which are then written as Markdown images. With `asLink` the options
 * are other files (3D models), written as plain Markdown links.
 */
function writeChoices(out: string[], choices: Choice[], imageLabel: (index: number) => string | undefined, asLink = false): void {
  if (choices.length === 0) { return; }
  choices.forEach((choice, i) => {
    const label = imageLabel(i);
    // Paths with spaces must be wrapped in <...> to stay a valid Markdown image link.
    const target = /\s/.test(choice.value) ? `<${choice.value}>` : choice.value;
    const text = label === undefined ? oneLine(choice.value) : `${asLink ? '' : '!'}[${label}](${target})`;
    out.push(`- [${choice.chosen ? 'x' : ' '}] ${text}`);
  });
  out.push('');
}

/** A property bullet: `- **Name:** value`. */
function property(name: string, value: string): string {
  return `- **${name}:** ${oneLine(value)}`;
}

/** List items and headings must stay on one line, so newlines become spaces. */
function oneLine(text: string): string {
  return text.replace(/\s*\r?\n\s*/g, ' ').trim();
}

/**
 * Free text may contain lines that start with '#', which Markdown would read as headings.
 * Those lines get a backslash in front ("\#"), which Markdown shows as a plain '#'.
 */
function escapeText(text: string): string {
  return text.split(/\r?\n/).map(line => (/^\s*#/.test(line) ? line.replace('#', '\\#') : line)).join('\n');
}

/** Reverses escapeText. */
function unescapeText(text: string): string {
  return text.split('\n').map(line => (/^\s*\\#/.test(line) ? line.replace('\\#', '#') : line)).join('\n');
}

// ---------------------------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------------------------

/**
 * A heading and everything under it. `body` holds the lines directly under the heading (before
 * the first sub-heading), `children` the sub-headings. Line numbers are kept for error messages.
 */
interface Node {
  level: number;        // 1 for '#', 2 for '##', ...; 0 for the invisible root
  title: string;
  line: number;         // 1-based line of the heading
  body: { text: string; line: number }[];
  children: Node[];
  rawStart: number;     // index of the heading line in the file, used to copy unknown sections verbatim
  rawEnd: number;       // index just after the section's last line
}

/** Reads Markdown text into a design document. Throws GddParseError when the text does not follow the format. */
export function parseGdd(text: string): DesignDocument {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const root = buildTree(lines);

  // Only blank lines may come before the title.
  const stray = root.body.find(l => l.text.trim() !== '');
  if (stray) { throw new GddParseError('Expected the game title ("# Name") before any other text', stray.line); }

  const titles = root.children.filter(n => n.level === 1);
  if (titles.length === 0) { throw new GddParseError('The document has no title. It must start with "# <game name>".'); }
  if (titles.length > 1) { throw new GddParseError('The document has more than one "# " title', titles[1].line); }
  if (root.children.some(n => n.level !== 1)) {
    const n = root.children.find(c => c.level !== 1)!;
    throw new GddParseError(`The heading "${n.title}" must come after the "# " title`, n.line);
  }

  const title = titles[0];
  const doc = createEmptyDesign();
  doc.name = title.title === UNTITLED ? '' : title.title;
  expectNoText(title, 'directly under the title');

  const seen = new Set<string>();
  const extras: string[] = [];
  for (const node of title.children) {
    const section = GDD_SECTIONS.find(s => same(s.heading, node.title));
    if (!section || node.level !== 2) {
      if (node.level !== 2) { throw new GddParseError(`The heading "${node.title}" should be a "## " section heading`, node.line); }
      // Unknown section: keep it exactly as it was written.
      extras.push(lines.slice(node.rawStart, node.rawEnd).join('\n').trim());
      continue;
    }
    if (seen.has(section.heading)) { throw new GddParseError(`The section "${section.heading}" appears twice`, node.line); }
    seen.add(section.heading);

    if (section.field) {
      expectNoChildren(node);
      setField(doc, section.field.key, readField(node, section.field));
    } else if (section.subfields) {
      expectNoText(node, `under "${section.heading}"`);
      const subSeen = new Set<string>();
      for (const child of node.children) {
        const sub = section.subfields.find(f => same(f.label, child.title));
        if (!sub) { throw new GddParseError(`Unknown heading "${child.title}" under "${section.heading}"`, child.line); }
        if (subSeen.has(sub.key)) { throw new GddParseError(`The heading "${sub.label}" appears twice`, child.line); }
        subSeen.add(sub.key);
        expectNoChildren(child);
        setField(doc, sub.key, readField(child, sub));
      }
    } else if (section.tree === 'levels') {
      expectNoText(node, 'under "Levels"');
      doc.levels = readPlaces(node.children, LEVEL_FORMAT);
    } else if (section.tree === 'ui') {
      expectNoText(node, 'under "UI"');
      doc.ui = readUi(node.children);
    } else if (section.tree === 'entities') {
      expectNoText(node, 'under "Entities"');
      doc.entities = node.children.map(readEntity);
      checkTree(doc.entities, node.children.map(n => n.line), 'entity');
    } else if (section.tree === 'events') {
      expectNoText(node, 'under "Events"');
      doc.events = readPlaces(node.children, EVENT_FORMAT);
    } else if (section.tree === 'quests') {
      expectNoText(node, 'under "Questchains"');
      doc.quests = readPlaces(node.children, QUEST_FORMAT);
    }
  }
  if (extras.length > 0) { doc.extraSections = extras; }
  return doc;
}

/** Splits the lines into a tree of headings. */
function buildTree(lines: string[]): Node {
  const root: Node = { level: 0, title: '', line: 0, body: [], children: [], rawStart: 0, rawEnd: lines.length };
  const stack: Node[] = [root];
  let inFence = false;
  lines.forEach((text, index) => {
    // Lines inside ``` code blocks are never headings.
    if (/^\s*(```|~~~)/.test(text)) { inFence = !inFence; }
    // A heading is 1 to 6 '#' followed by a space and its text, or by nothing at all: a bare "#" is
    // a heading without text, as in standard Markdown. "#tag" (no space) is not a heading.
    const m = inFence ? null : /^(#{1,6})(?:[ \t]+(.*?))?[ \t]*$/.exec(text);
    if (m) {
      // Closing hashes ("## Title ##") are not part of the title; a '#' inside a word ("C#") is.
      const title = (m[2] ?? '').replace(/(^|[ \t]+)#+$/, '').trim();
      const node: Node = { level: m[1].length, title, line: index + 1, body: [], children: [], rawStart: index, rawEnd: lines.length };
      // Close every open section at the same or a deeper level; the new heading belongs to the nearest higher one.
      while (stack[stack.length - 1].level >= node.level) {
        stack.pop()!.rawEnd = index;
      }
      stack[stack.length - 1].children.push(node);
      stack.push(node);
    } else {
      stack[stack.length - 1].body.push({ text, line: index + 1 });
    }
  });
  return root;
}

/** Reads the body of a simple field as text or as a list. */
function readField(node: Node, field: SimpleField): string | string[] {
  return field.kind === 'list' ? readList(node) : readText(node);
}

/** Free text: the body lines, without the escaping, trimmed. */
function readText(node: Node): string {
  return unescapeText(node.body.map(l => l.text).join('\n')).trim();
}

/**
 * A bullet list. Lines that are not bullets continue the previous item (this is how Markdown
 * treats wrapped list items); text before the first bullet is an error, so nothing is lost.
 */
function readList(node: Node): string[] {
  return readListLines(node).map(i => i.text);
}

/** Like readList, with the line each item starts on. */
function readListLines(node: Node): { text: string; line: number }[] {
  const items: { text: string; line: number }[] = [];
  for (const l of node.body) {
    const m = /^\s*[-*+]\s+(.*)$/.exec(l.text);
    if (m) {
      items.push({ text: m[1].trim(), line: l.line });
    } else if (l.text.trim()) {
      if (items.length === 0) { throw new GddParseError(`Expected a bullet list ("- item") under "${node.title}"`, l.line); }
      items[items.length - 1].text += ' ' + l.text.trim();
    }
  }
  return items;
}

/** Reads `- **Name:** value` bullets. Any other text is an error. */
function readProperties(node: Node, allowed: string[]): Map<string, string> {
  const props = new Map<string, string>();
  for (const l of node.body) {
    if (!l.text.trim()) { continue; }
    const m = /^\s*[-*+]\s+\*\*(.+?):\*\*\s*(.*)$/.exec(l.text);
    if (!m) { throw new GddParseError(`Expected a property ("- **Name:** value") under "${node.title}"`, l.line); }
    const name = allowed.find(a => same(a, m[1].trim()));
    if (!name) { throw new GddParseError(`Unknown property "${m[1]}" under "${node.title}"`, l.line); }
    props.set(name, m[2].trim());
  }
  return props;
}

/**
 * Reads levels, UI elements, events or quests. Each "### " heading is one item, with ID and Parent properties like
 * entities.
 *
 * Older files nested areas as deeper headings ("#### area" under "### level"). Those are still
 * read: every heading that is not one of the known sub-headings becomes an item inside its parent.
 * The file is then written back in the flat form on the next change.
 */
function readPlaces<T extends { id: string; name: string; parentId?: string }>(nodes: Node[], format: PlaceKind<T>, check = true): T[] {
  const items: T[] = [];
  const lines: number[] = [];
  const read = (node: Node, parentId: string | undefined) => {
    const props = readProperties(node, ['ID', 'Parent', ...format.properties.map(p => p.name)]);
    const item = { id: props.get('ID') || uniqueId(items, slug(node.title)), name: node.title } as T;
    const parent = props.get('Parent') || parentId;
    if (parent) { item.parentId = parent; }
    const isGroup = format.nesting === 'one level' && !parent;
    if (isGroup) { expectOnlyName(node, format); }
    for (const p of format.properties) {
      if (props.get(p.name)) { (item as any)[p.field] = props.get(p.name); }
    }
    items.push(item);
    lines.push(node.line);
    for (const child of node.children) {
      const sub = format.sections.find(x => same(x.heading, child.title));
      if (!sub) {
        if (format.nesting && !isGroup) { throw new GddParseError(`Unknown heading "${child.title}" under the ${format.label} "${node.title}"`, child.line); }
        read(child, item.id);   // an item written the old, nested way
        continue;
      }
      expectNoChildren(child);
      const value = sub.kind === 'text' ? readText(child) : sub.kind === 'list' ? readList(child)
        : sub.kind === 'files' ? readFiles(child) : readMechanics(child);
      const empty = typeof value === 'string' ? !value : Array.isArray(value) ? value.length === 0 : Object.keys(value).length === 0;
      if (!empty) { (item as any)[sub.field] = value; }
    }
  };
  nodes.forEach(node => read(node, undefined));
  if (check) {
    checkTree(items, lines, format.label);
    if (format.nesting === 'one level') {
      items.forEach((item, i) => {
        if (items.find(p => p.id === item.parentId)?.parentId) {
          throw new GddParseError(`The Parent of the ${format.label} "${item.name}" is another ${format.label}; it must be a ${format.label}chain`, lines[i]);
        }
      });
    }
  }
  return items;
}

/** Throws when a questchain has content that belongs to a quest: most likely the quest's Parent was forgotten. */
function expectOnlyName<T>(node: Node, format: PlaceKind<T>): void {
  const problem = (what: string, line: number) => new GddParseError(
    `"${node.title}" has no Parent, so it is a questchain and cannot have ${what}. Give it the ID of its questchain as Parent to make it a quest`, line);
  for (const l of node.body) {
    const name = /^\s*[-*+]\s+\*\*(.+?):\*\*/.exec(l.text)?.[1];
    if (name && format.properties.some(p => same(p.name, name))) { throw problem(`the property "${name}"`, l.line); }
  }
  const child = node.children.find(c => format.sections.some(s => same(s.heading, c.title)));
  if (child) { throw problem(`the heading "${child.title}"`, child.line); }
}

/**
 * Reads the UI tree. Older files had two lists instead: "### Menus" and "### HUD" with one bullet
 * per item. Those become a "Menus" and a "HUD" element with one element inside per bullet.
 */
function readUi(nodes: Node[]): UiElement[] {
  const isOldList = (node: Node) => (same(node.title, 'Menus') || same(node.title, 'HUD')) && node.children.length === 0
    && !node.body.some(l => /^\s*[-*+]\s+\*\*.+?:\*\*/.test(l.text));
  if (nodes.length > 0 && nodes.every(isOldList)) {
    const list = (title: string) => nodes.filter(n => same(n.title, title)).flatMap(readList);
    return uiFromLists(list('Menus'), list('HUD'));
  }
  return readPlaces(nodes, UI_FORMAT);
}

/** One entity: properties under its heading, then its sub-sections. */
function readEntity(node: Node): Entity {
  // "Visual type" is what older files call the Type.
  const props = readProperties(node, ['ID', 'Parent', 'Type', 'Visual type']);
  const entity: Entity = {
    id: props.get('ID') || slug(node.title),
    name: node.title,
    description: '',
    visualHints: [],
    animations: [],
    soundEffects: [],
    mechanics: {},
  };
  if (props.get('Parent')) { entity.parentId = props.get('Parent'); }
  const visualType = props.get('Type') || props.get('Visual type');
  if (visualType) {
    const known = VISUAL_TYPES.find(v => same(v, visualType));
    if (!known) { throw new GddParseError(`Unknown type "${visualType}" for "${node.title}". Use one of: ${VISUAL_TYPES.join(', ')}`, node.line); }
    entity.visualType = known as VisualType;
  }

  for (const child of node.children) {
    const key = (Object.keys(ENTITY_HEADINGS) as (keyof typeof ENTITY_HEADINGS)[]).find(k => same(ENTITY_HEADINGS[k], child.title));
    if (!key) { throw new GddParseError(`Unknown heading "${child.title}" under the entity "${node.title}"`, child.line); }
    if (key !== 'conceptArt' && key !== 'sounds') { expectNoChildren(child); }
    switch (key) {
      case 'description': entity.description = readText(child); break;
      case 'visualHints': entity.visualHints = readList(child); break;
      case 'animations': entity.animations = readList(child); break;
      case 'soundEffects': entity.soundEffects = readList(child); break;
      case 'mechanics': entity.mechanics = readMechanics(child); break;
      case 'files': { const files = readFiles(child); if (files.length > 0) { entity.files = files; } break; }
      case 'conceptArt': entity.conceptArt = readConceptArt(child); break;
      case 'models': { const models = readChoices(child, 'link'); if (models.length > 0) { entity.models = models; } break; }
      case 'sounds': { const sounds = readSounds(child); if (sounds.length > 0) { entity.sounds = sounds; } break; }
    }
  }
  return entity;
}

/**
 * Mechanics (and level properties) are `- name: value` bullets. Values that look like numbers become
 * numbers. An item without "name:" is reported on its own line, so GDD Import can set just that line aside.
 */
function readMechanics(node: Node): { [key: string]: string | number } {
  const result: { [key: string]: string | number } = {};
  for (const { text: item, line } of readListLines(node)) {
    const colon = item.indexOf(':');
    if (colon <= 0) { throw new GddParseError(`Expected "name: value" under "${node.title}", got "${item}"`, line); }
    const name = item.slice(0, colon).trim();
    const raw = item.slice(colon + 1).trim();
    result[name] = /^-?\d+(\.\d+)?$/.test(raw) ? Number(raw) : raw;
  }
  return result;
}

/** Linked files, as writeFiles writes them: `- [name](path) (type)`. */
function readFiles(node: Node): LinkedFile[] {
  return readListLines(node).map(({ text, line }) => {
    const m = /^\[((?:\\.|[^\]\\])*)\]\((?:<([^>]*)>|(\S*))\)\s*(?:\(([^()]*)\))?$/.exec(text);
    if (!m) { throw new GddParseError(`Expected a file as "[name](path) (type)" under "${node.title}", got "${text}"`, line); }
    return { name: m[1].replace(/\\(.)/g, '$1').trim(), path: (m[2] ?? m[3] ?? '').trim(), type: (m[4] ?? '').trim() };
  });
}

/** The concept art section of an entity. */
function readConceptArt(node: Node): ConceptArtState {
  expectNoText(node, 'under "Concept art"');
  const state: ConceptArtState = { prompts: [], conceptImages: [], tPoses: [] };
  for (const child of node.children) {
    expectNoChildren(child);
    if (same(child.title, CONCEPT_HEADINGS.prompts)) {
      // The user's own prompt is a property, before the checklist of options.
      const isOwn = (text: string) => /^\s*[-*+]\s+\*\*Prompt:\*\*/i.test(text);
      const own = readProperties({ ...child, body: child.body.filter(l => isOwn(l.text)) }, ['Prompt']).get('Prompt');
      if (own) { state.prompt = own; }
      state.prompts = readChoices({ ...child, body: child.body.filter(l => !isOwn(l.text)) }, 'text');
    } else if (same(child.title, CONCEPT_HEADINGS.conceptImages)) {
      state.conceptImages = readChoices(child, 'image');
    } else if (same(child.title, CONCEPT_HEADINGS.tPoses)) {
      state.tPoses = readChoices(child, 'image');
    } else if (same(child.title, CONCEPT_HEADINGS.crop)) {
      const area = readProperties(child, ['Area']).get('Area');
      if (area) { state.crop = readCrop(area, child.line); }
    } else {
      throw new GddParseError(`Unknown heading "${child.title}" under "Concept art"`, child.line);
    }
  }
  return state;
}

/** The generated sounds of an entity: a heading per sound effect, with its properties and a checklist of files. */
function readSounds(node: Node): GeneratedSound[] {
  expectNoText(node, 'under "Generated sounds"');
  const sounds: GeneratedSound[] = [];
  for (const child of node.children) {
    expectNoChildren(child);
    if (sounds.some(s => same(s.name, child.title))) { throw new GddParseError(`"${child.title}" is there twice under "${node.title}"`, child.line); }
    // The properties and the checklist share one body, so split it: a checklist item starts with "- [".
    const isChoice = (text: string) => /^\s*[-*+]\s+\[/.test(text);
    const props = readProperties({ ...child, body: child.body.filter(l => !isChoice(l.text)) }, ['Prompt', 'Seconds']);
    const sound: GeneratedSound = { name: child.title, files: readChoices({ ...child, body: child.body.filter(l => isChoice(l.text)) }, 'link') };
    if (props.get('Prompt')) { sound.prompt = props.get('Prompt'); }
    const seconds = props.get('Seconds');
    if (seconds) {
      if (!/^\d+(\.\d+)?$/.test(seconds)) { throw new GddParseError(`Seconds must be a number, got "${seconds}" under "${child.title}"`, child.line); }
      sound.seconds = Number(seconds);
    }
    sounds.push(sound);
  }
  return sounds;
}

/**
 * A checklist of options. For images each item must be a Markdown image, and for links (3D models, sounds)
 * a Markdown link; the path is the value.
 */
function readChoices(node: Node, kind: 'text' | 'image' | 'link'): Choice[] {
  const choices: Choice[] = [];
  for (const l of node.body) {
    if (!l.text.trim()) { continue; }
    const m = /^\s*[-*+]\s+\[([ xX])\]\s+(.*)$/.exec(l.text);
    if (!m) { throw new GddParseError(`Expected a checklist item ("- [ ] ..." or "- [x] ...") under "${node.title}"`, l.line); }
    let value = m[2].trim();
    if (kind !== 'text') {
      const img = /^(!?)\[[^\]]*\]\((?:<(.+)>|(\S+))\)$/.exec(value);
      if (kind === 'image' && !img?.[1]) { throw new GddParseError(`Expected an image ("![label](path)") under "${node.title}"`, l.line); }
      if (!img || (kind === 'link' && img[1])) { throw new GddParseError(`Expected a link ("[label](path)") under "${node.title}"`, l.line); }
      value = img[2] ?? img[3];
    }
    choices.push({ value, chosen: m[1] !== ' ' });
  }
  if (choices.filter(c => c.chosen).length > 1) {
    throw new GddParseError(`Only one item can be ticked ([x]) under "${node.title}"`, node.line);
  }
  return choices;
}

/** "x, y, width, height" in whole pixels. */
function readCrop(text: string, line: number): CropArea {
  const parts = text.split(',').map(p => p.trim());
  if (parts.length !== 4 || parts.some(p => !/^\d+$/.test(p))) {
    throw new GddParseError(`The crop area must be "x, y, width, height" in whole pixels, got "${text}"`, line);
  }
  const [x, y, width, height] = parts.map(Number);
  return { x, y, width, height };
}

/** IDs must be unique, every Parent must name an existing item, and no item may be inside itself. */
function checkTree(items: { id: string; name: string; parentId?: string }[], lines: number[], kind: string): void {
  const plural = kind === 'entity' ? 'entities' : `${kind}s`;
  const ids = new Set<string>();
  items.forEach((item, i) => {
    if (ids.has(item.id)) { throw new GddParseError(`Two ${plural} have the ID "${item.id}"`, lines[i]); }
    ids.add(item.id);
  });
  items.forEach((item, i) => {
    if (item.parentId && !ids.has(item.parentId)) {
      throw new GddParseError(`The ${kind} "${item.name}" has an unknown Parent "${item.parentId}"`, lines[i]);
    }
    if (item.parentId && wouldLoop(items, item.id, item.parentId)) {
      throw new GddParseError(`The ${kind} "${item.name}" is inside itself (its Parent chain comes back to it)`, lines[i]);
    }
  });
}

/** Throws when a heading has text directly under it where only sub-headings belong. */
function expectNoText(node: Node, where: string): void {
  const l = node.body.find(b => b.text.trim() !== '');
  if (l) { throw new GddParseError(`Unexpected text ${where}; write it under one of the headings`, l.line); }
}

/** Throws when a field that holds text or a list has sub-headings. */
function expectNoChildren(node: Node): void {
  if (node.children.length > 0) {
    throw new GddParseError(`Unexpected heading "${node.children[0].title}" under "${node.title}"`, node.children[0].line);
  }
}

/** Headings are matched without caring about upper or lower case or extra spaces. */
function same(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/** Makes an ID from a name, for entities written by hand without an ID: "Big Slime" -> "big-slime". */
export function slug(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'entity';
}
