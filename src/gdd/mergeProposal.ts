/**
 * Merge proposals: what GDD Import produces instead of changing the design document directly.
 *
 * A proposal is a JSON file next to the design document. It lists, for every part of the design
 * that the imported notes say something about (a field, a level, an entity, an extra section):
 *   - current:  what the design document says now,
 *   - imported: what each imported file (or part of a long file) says, grouped by that file,
 *   - proposed: what the design document will say after Apply.
 * The proposal starts with Brikstep's merge rules applied (see merge.ts). The user then changes it
 * in the merge proposal editor, with Keep Current / Use Imported / Add Imported buttons or by
 * typing in the proposed box. Apply writes the proposed values into the design document.
 *
 * Every value is plain text, so the file is readable and the proposed box can be edited freely:
 *   - text fields are the text itself, lists have one item per line,
 *   - a level or entity is its block of Markdown, exactly as in the design document,
 *   - an extra section is its Markdown.
 *
 * This file does not import VS Code, so it is unit tested.
 */

import { DesignDocument, Entity, GameEvent, Level, Quest, UiElement, createEmptyDesign, removeQuest } from '../model/designDocument';
import { SIMPLE_FIELDS, getField, setField, GDD_SECTIONS } from '../model/fields';
import { depthFirst } from '../model/tree';
import { alignIds, mergeDesign, normalize, same } from './merge';
import { UNTITLED, parseEntityBlock, parseEventBlock, parseGdd, parseLevelBlock, parseQuestBlock, parseUiBlock, serializeEntity, serializeEvent, serializeGdd, serializeLevel, serializeQuest, serializeUiElement } from './markdown';
import { GddParseError } from '../errors';

/** The file name ending that makes VS Code open a proposal in the merge proposal editor. */
export const PROPOSAL_SUFFIX = '.merge.json';

export type SectionKind = 'name' | 'text' | 'list' | 'ui' | 'level' | 'entity' | 'event' | 'quest' | 'extra';

/** One part of the design, as current, imported and proposed text. */
export interface ProposalSection {
  /** Unique within the proposal: 'name', a field key such as 'pitch', 'ui:<id>', 'level:<id>', 'entity:<id>', 'event:<id>', 'quest:<id>' or 'extra:<heading>'. */
  key: string;
  kind: SectionKind;
  /** The heading of the design document it belongs to, such as "Pitch" or "Entities", to group the editor. */
  group: string;
  /** What it is, for example "Tone", "Level: Green Hills" or "Entity: Slime". */
  label: string;
  /** '' when the design document does not have it yet. */
  current: string;
  /** What the imported files say about it; `source` is the index in MergeProposal.sources. */
  imported: { source: number; value: string }[];
  proposed: string;
}

export interface MergeProposal {
  format: 'brikstep-merge-proposal';
  version: 1;
  /** The design document, relative to the proposal file's folder. */
  document: string;
  created: string;
  /** When Apply wrote the proposal into the design document; the editor is read-only after that. */
  applied?: string;
  /** What Apply changed, in words. */
  appliedSummary?: string[];
  /** The imported files (or parts of long files), in order. */
  sources: { file: string }[];
  /** Things the import wants the user to know, such as parts that failed. */
  notes: string[];
  sections: ProposalSection[];
}

/** A copy of an entity without its concept art, which merges never touch. */
function withoutArt(entity: Entity): Entity {
  const copy = structuredClone(entity);
  delete copy.conceptArt;
  return copy;
}

/** The text of one section of a design document ('' when the document does not have it). */
function sectionValue(doc: DesignDocument, kind: SectionKind, key: string): string {
  switch (kind) {
    case 'name': return doc.name === UNTITLED ? '' : doc.name.trim();
    case 'text': return String(getField(doc, key as any) ?? '').trim();
    case 'list': return (getField(doc, key as any) as string[]).join('\n');
    case 'level': {
      const level = doc.levels.find(l => `level:${l.id}` === key);
      return level ? serializeLevel(level) : '';
    }
    case 'ui': {
      const element = doc.ui.find(u => `ui:${u.id}` === key);
      return element ? serializeUiElement(element) : '';
    }
    case 'entity': {
      const entity = doc.entities.find(e => `entity:${e.id}` === key);
      return entity ? serializeEntity(withoutArt(entity)) : '';
    }
    case 'event': {
      const event = doc.events.find(e => `event:${e.id}` === key);
      return event ? serializeEvent(event) : '';
    }
    case 'quest': {
      const quest = doc.quests.find(q => `quest:${q.id}` === key);
      return quest ? serializeQuest(quest) : '';
    }
    case 'extra': return (doc.extraSections ?? []).find(s => extraKey(s) === key)?.trim() ?? '';
  }
}

/** Extra sections are matched by their heading. */
function extraKey(section: string): string {
  return `extra:${normalize(section.split('\n')[0].replace(/^#+\s*/, ''))}`;
}

/** The group heading of a simple field. */
function fieldGroup(key: string): string {
  const section = GDD_SECTIONS.find(s => s.field?.key === key || s.subfields?.some(f => f.key === key));
  return section?.heading ?? 'Other';
}

/**
 * Builds a proposal from the current design and the converted imports (one per source).
 * Only parts where an import says something the design does not say yet are included.
 */
export function createProposal(current: DesignDocument, imports: { source: string; design: DesignDocument }[], document: string, notes: string[] = []): MergeProposal {
  // `merged` collects everything, with Brikstep's rules: it gives the first proposed values, and
  // aligning each import with it gives matching items the same ID across all imports.
  const merged = structuredClone(current);
  const aligned: DesignDocument[] = [];
  for (const imp of imports) {
    const copy = alignIds(merged, imp.design);
    aligned.push(copy);
    mergeDesign(merged, copy);
  }

  // Every part that can appear, in the order of the design document.
  const parts: { key: string; kind: SectionKind; group: string; label: string }[] = [{ key: 'name', kind: 'name', group: 'Name', label: 'Name' }];
  for (const field of SIMPLE_FIELDS) {
    parts.push({ key: field.key, kind: field.kind === 'list' ? 'list' : 'text', group: fieldGroup(field.key), label: field.label });
  }
  for (const element of merged.ui) {
    parts.push({ key: `ui:${element.id}`, kind: 'ui', group: 'UI', label: `UI: ${levelPath(merged.ui, element)}` });
  }
  for (const level of merged.levels) {
    parts.push({ key: `level:${level.id}`, kind: 'level', group: 'Levels', label: `Level: ${levelPath(merged.levels, level)}` });
  }
  for (const entity of merged.entities) {
    parts.push({ key: `entity:${entity.id}`, kind: 'entity', group: 'Entities', label: `Entity: ${entity.name}` });
  }
  for (const event of merged.events) {
    parts.push({ key: `event:${event.id}`, kind: 'event', group: 'Events', label: `Event: ${levelPath(merged.events, event)}` });
  }
  for (const quest of merged.quests) {
    parts.push({ key: `quest:${quest.id}`, kind: 'quest', group: 'Questchains', label: `${quest.parentId ? 'Quest' : 'Questchain'}: ${levelPath(merged.quests, quest)}` });
  }
  for (const extra of merged.extraSections ?? []) {
    parts.push({ key: extraKey(extra), kind: 'extra', group: 'Other sections', label: extra.split('\n')[0].replace(/^#+\s*/, '') });
  }

  const sections: ProposalSection[] = [];
  for (const part of parts) {
    const cur = sectionValue(current, part.kind, part.key);
    const imported = aligned
      .map((doc, source) => ({ source, value: sectionValue(doc, part.kind, part.key) }))
      .filter(i => i.value && !sameValue(part.kind, i.value, cur));
    if (imported.length === 0) { continue; }
    sections.push({ ...part, current: cur, imported, proposed: sectionValue(merged, part.kind, part.key) });
  }

  return {
    format: 'brikstep-merge-proposal',
    version: 1,
    document,
    created: new Date().toISOString(),
    sources: imports.map(i => ({ file: i.source })),
    notes,
    sections,
  };
}

/** True when an imported value adds nothing to the current one. */
function sameValue(kind: SectionKind, imported: string, current: string): boolean {
  if (kind === 'list') {
    const items = current.split('\n');
    return imported.split('\n').every(item => !item.trim() || items.some(c => same(c, item)));
  }
  if (same(imported, current)) { return true; }
  if ((kind === 'level' || kind === 'ui' || kind === 'entity') && current) {
    // A level or entity adds nothing when merging it in changes nothing and differs nowhere.
    try {
      const target = createEmptyDesign();
      const incoming = createEmptyDesign();
      if (kind === 'ui') {
        target.ui = [parseUiBlock(current)];
        incoming.ui = [{ ...parseUiBlock(imported), id: target.ui[0].id, name: target.ui[0].name }];
        if (target.ui[0].parentId) { incoming.ui[0].parentId = target.ui[0].parentId; } else { delete incoming.ui[0].parentId; }
      } else if (kind === 'level') {
        target.levels = [parseLevelBlock(current)];
        incoming.levels = [{ ...parseLevelBlock(imported), id: target.levels[0].id, name: target.levels[0].name }];
        if (target.levels[0].parentId) { incoming.levels[0].parentId = target.levels[0].parentId; } else { delete incoming.levels[0].parentId; }
      } else {
        target.entities = [parseEntityBlock(current)];
        incoming.entities = [{ ...parseEntityBlock(imported), id: target.entities[0].id, name: target.entities[0].name }];
        if (target.entities[0].parentId) { incoming.entities[0].parentId = target.entities[0].parentId; } else { delete incoming.entities[0].parentId; }
      }
      const before = serializeGdd(target);
      const summary = mergeDesign(target, incoming);
      return summary.conflicts.length === 0 && serializeGdd(target) === before;
    } catch {
      return false;
    }
  }
  if ((kind === 'event' || kind === 'quest') && current) {
    try {
      const merged = mergeBlocks(kind, current, imported);
      return merged.conflicts === 0 && same(merged.text, current);
    } catch {
      return false;
    }
  }
  return kind !== 'level' && kind !== 'ui' && kind !== 'entity' && kind !== 'event' && kind !== 'quest' && normalize(current).includes(normalize(imported));
}

/**
 * Merges what an import says about an event or quest into its proposed block, with the merge rules.
 * The name, ID and parent stay as proposed; only the other fields are filled in and added to.
 */
function mergeBlocks(kind: 'event' | 'quest', proposed: string, imported: string): { text: string; conflicts: number } {
  const target = createEmptyDesign();
  const incoming = createEmptyDesign();
  // The parent is not in these two small documents, so it is taken off while merging.
  if (kind === 'event') {
    const { parentId, ...event } = parseEventBlock(proposed);
    const { parentId: _, ...other } = parseEventBlock(imported);
    target.events = [event];
    incoming.events = [{ ...other, id: event.id, name: event.name }];
    const conflicts = mergeDesign(target, incoming).conflicts.length;
    return { text: serializeEvent({ ...target.events[0], ...(parentId ? { parentId } : {}) }), conflicts };
  }
  const { parentId, ...quest } = parseQuestBlock(proposed);
  const { parentId: _, ...other } = parseQuestBlock(imported);
  target.quests = [quest];
  incoming.quests = [{ ...other, id: quest.id, name: quest.name }];
  const conflicts = mergeDesign(target, incoming).conflicts.length;
  return { text: serializeQuest({ ...target.quests[0], ...(parentId ? { parentId } : {}) }), conflicts };
}

/** "Europe / France / Paris": a level (or UI element) with the names of the ones it is inside. */
function levelPath(levels: { id: string; name: string; parentId?: string }[], level: { id: string; name: string; parentId?: string }): string {
  const names = [level.name];
  const seen = new Set([level.id]);
  for (let p = levels.find(l => l.id === level.parentId); p && !seen.has(p.id); p = levels.find(l => l.id === p!.parentId)) {
    names.unshift(p.name);
    seen.add(p.id);
  }
  return names.join(' / ');
}

/** Reads a proposal file. Throws an Error that says what is wrong. */
export function readProposal(text: string): MergeProposal {
  let data: any;
  try { data = JSON.parse(text); } catch (error) { throw new Error(`This merge proposal is not valid JSON: ${(error as Error).message}`); }
  if (data?.format !== 'brikstep-merge-proposal' || !Array.isArray(data.sections)) {
    throw new Error('This file is not a Brikstep merge proposal.');
  }
  return data as MergeProposal;
}

/** Writes a proposal as readable JSON. */
export function writeProposal(proposal: MergeProposal): string {
  return JSON.stringify(proposal, null, 2) + '\n';
}

// ---------------------------------------------------------------------------------------------
// The editor's buttons
// ---------------------------------------------------------------------------------------------

/** Keep Current: the proposed value becomes the current one again. */
export function keepCurrent(section: ProposalSection): void {
  section.proposed = section.current;
}

/** Use Imported: the proposed value becomes what one imported file says. */
export function useImported(section: ProposalSection, index: number): void {
  section.proposed = importedValue(section, index);
}

/**
 * Add Imported: adds what one imported file says to the proposed value. Text is added as a new
 * paragraph, list items that are missing are added, and a level or entity is merged field by field
 * (empty fields filled, items and properties added) with the merge rules.
 * @throws GddParseError when the proposed level or entity was edited into something unreadable.
 */
export function addImported(section: ProposalSection, index: number): void {
  const value = importedValue(section, index);
  const proposed = section.proposed.trim();
  if (!proposed) { section.proposed = value; return; }
  switch (section.kind) {
    case 'name':
      section.proposed = value;
      break;
    case 'text':
    case 'extra':
      if (!normalize(proposed).includes(normalize(section.kind === 'extra' ? value.split('\n').slice(1).join('\n') : value))) {
        section.proposed = `${proposed}\n\n${section.kind === 'extra' ? value.split('\n').slice(1).join('\n').trim() : value}`;
      }
      break;
    case 'list': {
      const items = proposed.split('\n').filter(i => i.trim());
      for (const item of value.split('\n')) {
        if (item.trim() && !items.some(i => same(i, item))) { items.push(item.trim()); }
      }
      section.proposed = items.join('\n');
      break;
    }
    case 'level': {
      const target = blankDesign();
      target.levels = [parseLevelBlock(proposed)];
      const incoming = blankDesign();
      incoming.levels = [{ ...parseLevelBlock(value), id: target.levels[0].id }];
      // The parent is kept as proposed; merging only fills in and adds.
      if (target.levels[0].parentId) { incoming.levels[0].parentId = target.levels[0].parentId; } else { delete incoming.levels[0].parentId; }
      incoming.levels[0].name = target.levels[0].name;
      mergeDesign(target, incoming);
      section.proposed = serializeLevel(target.levels[0]);
      break;
    }
    case 'ui': {
      const target = blankDesign();
      target.ui = [parseUiBlock(proposed)];
      const incoming = blankDesign();
      incoming.ui = [{ ...parseUiBlock(value), id: target.ui[0].id, name: target.ui[0].name }];
      if (target.ui[0].parentId) { incoming.ui[0].parentId = target.ui[0].parentId; } else { delete incoming.ui[0].parentId; }
      mergeDesign(target, incoming);
      section.proposed = serializeUiElement(target.ui[0]);
      break;
    }
    case 'event':
    case 'quest':
      section.proposed = mergeBlocks(section.kind, proposed, value).text;
      break;
    case 'entity': {
      const target = blankDesign();
      target.entities = [parseEntityBlock(proposed)];
      const incoming = blankDesign();
      incoming.entities = [{ ...parseEntityBlock(value), id: target.entities[0].id, name: target.entities[0].name }];
      delete incoming.entities[0].parentId;
      mergeDesign(target, incoming);
      section.proposed = serializeEntity(target.entities[0]);
      break;
    }
  }
}

function importedValue(section: ProposalSection, index: number): string {
  const item = section.imported[index];
  if (!item) { throw new Error('Unknown imported value'); }
  return item.value;
}

function blankDesign(): DesignDocument {
  return createEmptyDesign();
}

// ---------------------------------------------------------------------------------------------
// Apply
// ---------------------------------------------------------------------------------------------

/**
 * Writes the proposal into `doc` (changing it) and returns what changed, in words.
 *
 * Only sections whose proposed value differs from the recorded current value are written, so
 * changes made to the design document after the import are kept everywhere else. An empty
 * proposed UI element, level, entity, event or quest removes it (its children move up; the quests of
 * a removed questchain are removed with it).
 * @throws GddParseError naming the section when a proposed value cannot be read.
 */
export function applyProposal(doc: DesignDocument, proposal: MergeProposal): string[] {
  const changes: string[] = [];
  for (const section of proposal.sections) {
    if (section.proposed.trim() === section.current.trim()) { continue; }
    try {
      applySection(doc, section);
    } catch (error) {
      throw new GddParseError(`${section.label}: ${(error as Error).message}`);
    }
    changes.push(section.label);
  }
  doc.ui = depthFirst(doc.ui) as UiElement[];
  doc.levels = depthFirst(doc.levels) as Level[];
  doc.entities = depthFirst(doc.entities) as Entity[];
  doc.events = depthFirst(doc.events) as GameEvent[];
  doc.quests = depthFirst(doc.quests) as Quest[];
  // The result must be a valid design document (for example, every Parent must exist).
  try {
    parseGdd(serializeGdd(doc));
  } catch (error) {
    throw new GddParseError(`The result would not be a valid design document: ${(error as Error).message}`);
  }
  return changes;
}

function applySection(doc: DesignDocument, section: ProposalSection): void {
  const proposed = section.proposed.trim();
  switch (section.kind) {
    case 'name':
      doc.name = proposed;
      break;
    case 'text':
      setField(doc, section.key as any, proposed);
      break;
    case 'list':
      setField(doc, section.key as any, proposed.split('\n').map(i => i.replace(/^\s*[-*+]\s+/, '').trim()).filter(Boolean));
      break;
    case 'ui':
      replaceItem(doc.ui, section.key.slice('ui:'.length), proposed ? parseUiBlock(proposed) : undefined);
      break;
    case 'level':
      replaceItem(doc.levels, section.key.slice('level:'.length), proposed ? parseLevelBlock(proposed) : undefined);
      break;
    case 'event':
      replaceItem(doc.events, section.key.slice('event:'.length), proposed ? parseEventBlock(proposed) : undefined);
      break;
    case 'quest': {
      const id = section.key.slice('quest:'.length);
      if (proposed) {
        replaceItem(doc.quests, id, parseQuestBlock(proposed));
      } else if (doc.quests.some(q => q.id === id)) {
        removeQuest(doc, id);
      }
      break;
    }
    case 'entity': {
      const id = section.key.slice('entity:'.length);
      const entity = proposed ? parseEntityBlock(proposed) : undefined;
      // Concept art is not part of the proposal; keep what the entity already has.
      const art = doc.entities.find(e => e.id === id)?.conceptArt;
      if (entity && art && !entity.conceptArt) { entity.conceptArt = art; }
      replaceItem(doc.entities, id, entity);
      break;
    }
    case 'extra': {
      const extras = (doc.extraSections ?? []).filter(s => extraKey(s) !== section.key);
      const index = (doc.extraSections ?? []).findIndex(s => extraKey(s) === section.key);
      if (proposed) { extras.splice(index === -1 ? extras.length : index, 0, proposed); }
      doc.extraSections = extras.length > 0 ? extras : undefined;
      if (!doc.extraSections) { delete doc.extraSections; }
      break;
    }
  }
}

/** Replaces the item with `id` by `item` in its place, adds it at the end, or removes it (item undefined). */
function replaceItem<T extends { id: string; parentId?: string }>(items: T[], id: string, item: T | undefined): void {
  const index = items.findIndex(i => i.id === id);
  if (!item) {
    if (index !== -1) {
      const [removed] = items.splice(index, 1);
      for (const child of items) {
        if (child.parentId === id) { if (removed.parentId) { child.parentId = removed.parentId; } else { delete child.parentId; } }
      }
    }
    return;
  }
  if (index === -1) { items.push(item); } else { items[index] = item; }
}
