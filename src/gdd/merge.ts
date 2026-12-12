/**
 * Merging an imported design document into an existing one (used by GDD Import).
 *
 * The AI model converts one source file at a time into a design document. This module then adds
 * that result to the user's document with plain rules, not with the AI, so nothing the user already
 * wrote is lost or rewritten behind their back:
 *   - an empty field is filled in with the imported text,
 *   - list items that are not there yet are added (lists never lose items),
 *   - levels, areas and entities are matched by name: new ones are added, matching ones are
 *     merged with the same rules,
 *   - when a field already has different text, nothing changes yet: the difference is returned as
 *     a "conflict", and the user decides whether to take the imported version.
 *
 * mergeDesign changes the target document directly. This file does not import VS Code, so it is unit tested.
 */

import { DesignDocument, Entity, Level, Area } from '../model/designDocument';
import { SIMPLE_FIELDS, getField, setField } from '../model/fields';
import { UNTITLED, slug } from './markdown';

/** A field where the existing document and the import say different things. */
export interface MergeConflict {
  /** What the field is, for example "Tone" or "Description of Slime". */
  label: string;
  current: string;
  imported: string;
  /** Replaces the current value with the imported one. */
  apply: () => void;
}

/** What a merge did, for the confirmation message. */
export interface MergeSummary {
  /** Fields that were empty and are now filled in (or extended with more text). */
  filled: string[];
  /** Things that were added: list items, levels, areas, entities and extra sections. */
  added: string[];
  conflicts: MergeConflict[];
}

/** Compares texts the way a person would: ignoring case, spacing and line breaks. */
function same(a: string, b: string): boolean {
  return normalize(a) === normalize(b);
}

function normalize(text: string): string {
  return text.toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * Merges `imported` into `target` (changing target) and reports what happened.
 * Concept art results in the import are ignored; they only come from the concept art workflow.
 */
export function mergeDesign(target: DesignDocument, imported: DesignDocument): MergeSummary {
  const summary: MergeSummary = { filled: [], added: [], conflicts: [] };

  /** The rule for one text field: fill if empty, keep if the same, otherwise a conflict. */
  const mergeText = (label: string, current: string, incoming: string, set: (value: string) => void) => {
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
      summary.conflicts.push({ label, current: cur, imported: imp, apply: () => set(imp) });
    }
  };

  /** The rule for a list: add the items that are not in it yet. */
  const mergeList = (label: string, list: string[], incoming: string[]) => {
    let count = 0;
    for (const item of incoming) {
      if (item.trim() && !list.some(existing => same(existing, item))) {
        list.push(item.trim());
        count++;
      }
    }
    if (count > 0) { summary.added.push(`${label}: ${count} item${count === 1 ? '' : 's'}`); }
  };

  // The game name: only filled in when the document has none yet.
  if ((!target.name.trim() || target.name === UNTITLED) && imported.name.trim() && imported.name !== UNTITLED) {
    target.name = imported.name.trim();
    summary.filled.push('Name');
  }

  for (const field of SIMPLE_FIELDS) {
    const incoming = getField(imported, field.key);
    const current = getField(target, field.key);
    if (Array.isArray(current) && Array.isArray(incoming)) {
      mergeList(field.label, current, incoming);
    } else if (typeof current === 'string' && typeof incoming === 'string') {
      mergeText(field.label, current, incoming, value => setField(target, field.key, value));
    }
  }

  mergeLevelNodes(target.levels, imported.levels, mergeText, summary, 'Level');
  mergeEntities(target, imported, mergeText, mergeList, summary);

  // Sections Brikstep does not know (such as "## Notes") are added unless the same text is already there.
  for (const section of imported.extraSections ?? []) {
    if (!(target.extraSections ?? []).some(existing => same(existing, section))) {
      target.extraSections = [...(target.extraSections ?? []), section];
      summary.added.push(`Section "${section.split('\n')[0].replace(/^#+\s*/, '')}"`);
    }
  }
  return summary;
}

type TextRule = (label: string, current: string, incoming: string, set: (value: string) => void) => void;
type ListRule = (label: string, list: string[], incoming: string[]) => void;

/** Merges levels (or the areas inside one level or area), matching them by name. */
function mergeLevelNodes(target: (Level | Area)[], incoming: (Level | Area)[], mergeText: TextRule, summary: MergeSummary, kind: string): void {
  for (const node of incoming) {
    const match = target.find(t => same(t.name, node.name));
    if (!match) {
      target.push(structuredClone(node));   // structuredClone makes a full copy, children included
      summary.added.push(`${kind} "${node.name}"`);
      continue;
    }
    mergeText(`Music of ${match.name}`, match.music ?? '', node.music ?? '', value => { match.music = value; });
    mergeLevelNodes(childrenOf(match), childrenOf(node), mergeText, summary, 'Area');
  }
}

/** A level's children are its areas; an area's children are its subareas. */
function childrenOf(node: Level | Area): Area[] {
  return 'areas' in node ? node.areas : node.subareas;
}

/** Merges entities, matching them by name, and keeps parent links pointing at the right entities. */
function mergeEntities(target: DesignDocument, imported: DesignDocument, mergeText: TextRule, mergeList: ListRule, summary: MergeSummary): void {
  // The import has its own IDs; this remembers which entity in the target each imported ID became.
  const idMap = new Map<string, string>();

  for (const entity of imported.entities) {
    const match = target.entities.find(e => same(e.name, entity.name));
    if (!match) {
      const copy: Entity = structuredClone(entity);
      delete copy.conceptArt;
      delete copy.parentId;   // set below, once every imported entity has its ID in the target
      copy.id = uniqueId(target.entities, entity.id || slug(entity.name));
      target.entities.push(copy);
      idMap.set(entity.id, copy.id);
      summary.added.push(`Entity "${entity.name}"`);
      continue;
    }
    idMap.set(entity.id, match.id);
    mergeText(`Description of ${match.name}`, match.description, entity.description, value => { match.description = value; });
    mergeList(`Visual hints of ${match.name}`, match.visualHints, entity.visualHints);
    mergeList(`Animations of ${match.name}`, match.animations, entity.animations);
    mergeList(`Sound effects of ${match.name}`, match.soundEffects, entity.soundEffects);
    if (entity.visualType) {
      mergeText(`Visual type of ${match.name}`, match.visualType ?? '', entity.visualType, () => { match.visualType = entity.visualType; });
    }
    let added = 0;
    for (const [key, value] of Object.entries(entity.mechanics)) {
      if (!(key in match.mechanics)) {
        match.mechanics[key] = value;
        added++;
      } else if (String(match.mechanics[key]) !== String(value)) {
        summary.conflicts.push({ label: `Mechanic "${key}" of ${match.name}`, current: String(match.mechanics[key]), imported: String(value), apply: () => { match.mechanics[key] = value; } });
      }
    }
    if (added > 0) { summary.added.push(`Mechanics of ${match.name}: ${added}`); }
  }

  // Parent links, now that every imported entity has an ID in the target.
  for (const entity of imported.entities) {
    const child = target.entities.find(e => e.id === idMap.get(entity.id))!;
    const parentId = entity.parentId ? idMap.get(entity.parentId) : undefined;
    if (!parentId || child.parentId === parentId) { continue; }
    const setParent = () => { if (!wouldLoop(target.entities, child.id, parentId)) { child.parentId = parentId; } };
    if (!child.parentId) {
      setParent();
    } else {
      const name = (id: string) => target.entities.find(e => e.id === id)?.name ?? id;
      summary.conflicts.push({ label: `Parent of ${child.name}`, current: name(child.parentId), imported: name(parentId), apply: setParent });
    }
  }
}

/** True when making `parentId` the parent of `childId` would make an entity its own ancestor. */
function wouldLoop(entities: Entity[], childId: string, parentId: string): boolean {
  for (let id: string | undefined = parentId; id; id = entities.find(e => e.id === id)?.parentId) {
    if (id === childId) { return true; }
  }
  return false;
}

/** Makes an ID that no other entity has yet: "slime", "slime-2", "slime-3", ... */
function uniqueId(entities: Entity[], base: string): string {
  let id = base;
  for (let n = 2; entities.some(e => e.id === id); n++) { id = `${base}-${n}`; }
  return id;
}
