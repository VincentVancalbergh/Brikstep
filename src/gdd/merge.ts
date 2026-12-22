/**
 * Merging an imported design document into an existing one (used by GDD Import).
 *
 * The AI model converts one source file at a time into a design document. This module combines
 * that result with the user's document using plain rules, not the AI, so nothing the user already
 * wrote is lost or rewritten behind their back:
 *   - an empty field is filled in with the imported text,
 *   - list items that are not there yet are added (lists never lose items),
 *   - entities are matched by name, levels, UI elements, events and quests by name inside the same parent: new ones are
 *     added, matching ones are merged with the same rules,
 *   - when a field already has different text, it is left alone and reported as a "conflict".
 *
 * Import does not apply this directly: it builds a merge proposal with it (see mergeProposal.ts),
 * which the user reviews and changes before anything reaches the design document.
 *
 * This file does not import VS Code, so it is unit tested.
 */

import { DesignDocument, Entity, GameEvent, Level, Quest, UiElement, followEventIds } from '../model/designDocument';
import { SIMPLE_FIELDS, getField, setField } from '../model/fields';
import { depthFirst, uniqueId, wouldLoop } from '../model/tree';
import { UNTITLED, slug } from './markdown';

/** A field where the existing document and the import say different things. */
export interface MergeConflict {
  /** What the field is, for example "Tone" or "Description of Slime". */
  label: string;
  current: string;
  imported: string;
}

/** What a merge did. */
export interface MergeSummary {
  /** Fields that were empty and are now filled in (or extended with more text). */
  filled: string[];
  /** Things that were added: list items, levels, entities and extra sections. */
  added: string[];
  conflicts: MergeConflict[];
}

/** Compares texts the way a person would: ignoring case, spacing and line breaks. */
export function same(a: string, b: string): boolean {
  return normalize(a) === normalize(b);
}

export function normalize(text: string): string {
  return text.toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * Returns a copy of `imported` whose levels and entities use the IDs of the matching ones in
 * `reference`, so both documents can be compared item by item. Items that have no match get a new
 * ID that `reference` does not use yet. Parent links are translated too; concept art is dropped,
 * since it only ever comes from the concept art workflow.
 */
export function alignIds(reference: DesignDocument, imported: DesignDocument): DesignDocument {
  const copy = structuredClone(imported);

  // Entities: matched by name.
  const entityIds = new Map<string, string>();
  const takenEntities = [...reference.entities];
  for (const entity of copy.entities) {
    const match = reference.entities.find(e => same(e.name, entity.name));
    const id = match?.id ?? entityIds.get(`name:${normalize(entity.name)}`) ?? uniqueId(takenEntities, entity.id || slug(entity.name));
    entityIds.set(entity.id, id);
    entityIds.set(`name:${normalize(entity.name)}`, id);
    takenEntities.push({ ...entity, id });
  }
  for (const entity of copy.entities) {
    delete entity.conceptArt;
    delete entity.models;
    delete entity.sounds;
    entity.id = entityIds.get(entity.id)!;
  }
  for (const entity of copy.entities) {
    const parent = entity.parentId ? entityIds.get(entity.parentId) : undefined;
    if (parent && parent !== entity.id) { entity.parentId = parent; } else { delete entity.parentId; }
  }

  // Levels and UI elements: matched by name inside the same (already matched) parent, because
  // names such as "Boss room" or "Back button" can appear in many places.
  copy.levels = alignTree(reference.levels, copy.levels);
  copy.ui = alignTree(reference.ui, copy.ui);

  // Events and quests: the same, and the quests follow the events whose IDs changed.
  const oldEventIds = copy.events.map(event => ({ event, id: event.id }));
  copy.events = alignTree(reference.events, copy.events);
  followEventIds(copy.quests, new Map(oldEventIds.map(({ event, id }) => [id, event.id])));
  copy.quests = alignTree(reference.quests, copy.quests);
  return copy;
}

/** Gives the items of `items` the IDs of their matches in `reference` (same name, same parent). Parents come first. */
function alignTree<T extends { id: string; name: string; parentId?: string }>(reference: T[], items: T[]): T[] {
  const ids = new Map<string, string>();
  const taken: { id: string; name: string }[] = [...reference];
  const ordered = depthFirst(items) as T[];
  for (const item of ordered) {
    const parent = item.parentId ? ids.get(item.parentId) : undefined;
    const key = `${parent ?? ''}/${normalize(item.name)}`;
    const match = reference.find(r => same(r.name, item.name) && r.parentId === parent);
    const id = match?.id ?? ids.get(key) ?? uniqueId(taken, item.id || slug(item.name));
    ids.set(item.id, id);
    ids.set(key, id);
    taken.push({ id, name: item.name });
    item.id = id;
    if (parent) { item.parentId = parent; } else { delete item.parentId; }
  }
  return ordered;
}

/**
 * Merges `imported` into `target` (changing target) and reports what happened.
 */
export function mergeDesign(target: DesignDocument, imported: DesignDocument): MergeSummary {
  const summary: MergeSummary = { filled: [], added: [], conflicts: [] };
  const aligned = alignIds(target, imported);

  /** The rule for one text field: fill if empty, keep if the same, otherwise a conflict. */
  const mergeText: TextRule = (label, current, incoming, set) => {
    const cur = current.trim();
    const imp = incoming.trim();
    if (!imp || same(cur, imp) || normalize(cur).includes(normalize(imp))) { return; }
    if (!cur) {
      set(imp);
      summary.filled.push(label);
    } else if (normalize(imp).includes(normalize(cur))) {
      // The import says everything the current text says, and more: take the longer text.
      set(imp);
      summary.filled.push(`${label} (extended)`);
    } else {
      summary.conflicts.push({ label, current: cur, imported: imp });
    }
  };

  /** The rule for a list: add the items that are not in it yet. */
  const mergeList: ListRule = (label, list, incoming) => {
    let count = 0;
    for (const item of incoming) {
      if (item.trim() && !list.some(existing => same(existing, item))) {
        list.push(item.trim());
        count++;
      }
    }
    if (count > 0) { summary.added.push(`${label}: ${count} item${count === 1 ? '' : 's'}`); }
  };

  /** The rule for name: value pairs (mechanics, level properties): add new names, report different values. */
  const mergePairs = (kind: string, owner: string, pairs: { [key: string]: string | number }, incoming: { [key: string]: string | number }) => {
    let added = 0;
    for (const [key, value] of Object.entries(incoming)) {
      if (!(key in pairs)) {
        pairs[key] = value;
        added++;
      } else if (String(pairs[key]) !== String(value)) {
        summary.conflicts.push({ label: `${kind} "${key}" of ${owner}`, current: String(pairs[key]), imported: String(value) });
      }
    }
    return added;
  };

  // The game name: only filled in when the document has none yet.
  if ((!target.name.trim() || target.name === UNTITLED) && aligned.name.trim() && aligned.name !== UNTITLED) {
    target.name = aligned.name.trim();
    summary.filled.push('Name');
  }

  for (const field of SIMPLE_FIELDS) {
    const incoming = getField(aligned, field.key);
    const current = getField(target, field.key);
    if (Array.isArray(current) && Array.isArray(incoming)) {
      mergeList(field.label, current, incoming);
    } else if (typeof current === 'string' && typeof incoming === 'string') {
      mergeText(field.label, current, incoming, value => setField(target, field.key, value));
    }
  }

  // Levels.
  for (const level of aligned.levels) {
    const match = target.levels.find(l => l.id === level.id);
    if (!match) {
      target.levels.push(structuredClone(level));
      summary.added.push(`Level "${level.name}"`);
      continue;
    }
    mergeText(`Kind of ${match.name}`, match.kind ?? '', level.kind ?? '', value => { match.kind = value; });
    mergeText(`Music of ${match.name}`, match.music ?? '', level.music ?? '', value => { match.music = value; });
    mergeText(`Description of ${match.name}`, match.description ?? '', level.description ?? '', value => { match.description = value; });
    const properties = { ...(match.properties ?? {}) };
    const added = mergePairs('Property', match.name, properties, level.properties ?? {});
    if (Object.keys(properties).length > 0) { match.properties = properties; }
    if (added > 0) { summary.added.push(`Properties of ${match.name}: ${added}`); }
  }

  // UI elements: the same rules as levels.
  for (const element of aligned.ui) {
    const match = target.ui.find(u => u.id === element.id);
    if (!match) {
      target.ui.push(structuredClone(element));
      summary.added.push(`UI element "${element.name}"`);
      continue;
    }
    mergeText(`Kind of ${match.name}`, match.kind ?? '', element.kind ?? '', value => { match.kind = value; });
    mergeText(`Description of ${match.name}`, match.description ?? '', element.description ?? '', value => { match.description = value; });
    const hints = [...(match.visualHints ?? [])];
    mergeList(`Visual hints of ${match.name}`, hints, element.visualHints ?? []);
    if (hints.length > 0) { match.visualHints = hints; }
    const properties = { ...(match.properties ?? {}) };
    const added = mergePairs('Property', match.name, properties, element.properties ?? {});
    if (Object.keys(properties).length > 0) { match.properties = properties; }
    if (added > 0) { summary.added.push(`Properties of ${match.name}: ${added}`); }
  }

  // Events.
  for (const event of aligned.events) {
    const match = target.events.find(e => e.id === event.id);
    if (!match) {
      target.events.push(structuredClone(event));
      summary.added.push(`Event "${event.name}"`);
      continue;
    }
    mergeText(`Trigger of ${match.name}`, match.trigger ?? '', event.trigger ?? '', value => { match.trigger = value; });
  }

  // Questchains and quests.
  for (const quest of aligned.quests) {
    const match = target.quests.find(q => q.id === quest.id);
    if (!match) {
      target.quests.push(structuredClone(quest));
      summary.added.push(`${quest.parentId ? 'Quest' : 'Questchain'} "${quest.name}"`);
      continue;
    }
    const texts: [string, 'availableOn' | 'presentedBy' | 'endsOn' | 'startText' | 'progressionText' | 'completionText'][] = [
      ['Available on', 'availableOn'], ['Presented by', 'presentedBy'], ['Ends on', 'endsOn'],
      ['Start text', 'startText'], ['Progression text', 'progressionText'], ['Completion text', 'completionText'],
    ];
    for (const [label, key] of texts) {
      mergeText(`${label} of ${match.name}`, match[key] ?? '', quest[key] ?? '', value => { match[key] = value; });
    }
    const lists: [string, 'objectives' | 'eventEffects'][] = [['Objectives', 'objectives'], ['Event effects', 'eventEffects']];
    for (const [label, key] of lists) {
      const list = [...(match[key] ?? [])];
      mergeList(`${label} of ${match.name}`, list, quest[key] ?? []);
      if (list.length > 0) { match[key] = list; }
    }
    const rewards = { ...(match.rewards ?? {}) };
    const added = mergePairs('Reward', match.name, rewards, quest.rewards ?? {});
    if (Object.keys(rewards).length > 0) { match.rewards = rewards; }
    if (added > 0) { summary.added.push(`Rewards of ${match.name}: ${added}`); }
  }

  // Entities.
  for (const entity of aligned.entities) {
    const match = target.entities.find(e => e.id === entity.id);
    if (!match) {
      target.entities.push(structuredClone(entity));
      summary.added.push(`Entity "${entity.name}"`);
      continue;
    }
    mergeText(`Description of ${match.name}`, match.description, entity.description, value => { match.description = value; });
    mergeList(`Visual hints of ${match.name}`, match.visualHints, entity.visualHints);
    mergeList(`Animations of ${match.name}`, match.animations, entity.animations);
    mergeList(`Sound effects of ${match.name}`, match.soundEffects, entity.soundEffects);
    if (entity.visualType) {
      mergeText(`Type of ${match.name}`, match.visualType ?? '', entity.visualType, () => { match.visualType = entity.visualType; });
    }
    const added = mergePairs('Mechanic', match.name, match.mechanics, entity.mechanics);
    if (added > 0) { summary.added.push(`Mechanics of ${match.name}: ${added}`); }
    // Parent links: an entity without a parent gets the imported one; a different parent is a conflict.
    if (entity.parentId && match.parentId !== entity.parentId) {
      const name = (id: string) => target.entities.find(e => e.id === id)?.name ?? aligned.entities.find(e => e.id === id)?.name ?? id;
      if (!match.parentId) {
        if (!wouldLoop(target.entities, match.id, entity.parentId)) { match.parentId = entity.parentId; }
      } else {
        summary.conflicts.push({ label: `Parent of ${match.name}`, current: name(match.parentId), imported: name(entity.parentId) });
      }
    }
  }
  // New items may name a parent that comes later in the list; put every list back in tree order.
  target.levels = depthFirst(target.levels) as Level[];
  target.ui = depthFirst(target.ui) as UiElement[];
  target.entities = depthFirst(target.entities) as Entity[];
  target.events = depthFirst(target.events) as GameEvent[];
  target.quests = depthFirst(target.quests) as Quest[];

  // Sections Brikstep does not know (such as "## Notes") are added unless the same text is already there.
  for (const section of aligned.extraSections ?? []) {
    if (!(target.extraSections ?? []).some(existing => same(existing, section))) {
      target.extraSections = [...(target.extraSections ?? []), section];
      summary.added.push(`Section "${section.split('\n')[0].replace(/^#+\s*/, '')}"`);
    }
  }
  return summary;
}

type TextRule = (label: string, current: string, incoming: string, set: (value: string) => void) => void;
type ListRule = (label: string, list: string[], incoming: string[]) => void;
