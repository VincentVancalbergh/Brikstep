/**
 * Helpers for the trees of the design document: UI, levels, entities, events and questchains.
 *
 * All are stored the same way: a flat list in which every item has an `id` and, unless it is at
 * the top, the `parentId` of the item it sits under. The order of the list is the order on screen:
 * children of the same parent appear in the order they have in the list. Keeping it flat means a
 * tree can be any depth, and the Markdown file needs no nested headings.
 *
 * This file does not import VS Code, so it is unit tested.
 */

/** What every tree item has. */
export interface TreeItem {
  id: string;
  name: string;
  parentId?: string;
}

/** Where a dragged item goes, relative to the item it is dropped on. */
export type DropPosition = 'before' | 'after' | 'inside';

/** The direct children of `parentId` (undefined: the top level), in their order. */
export function childrenOf<T extends TreeItem>(items: T[], parentId: string | undefined): T[] {
  return items.filter(i => i.parentId === parentId);
}

/** The item and its ancestors, from the top of the tree down to the item. */
export function chainOf<T extends TreeItem>(items: T[], id: string): T[] {
  const chain: T[] = [];
  const seen = new Set<string>();
  for (let current = items.find(i => i.id === id); current; current = current.parentId ? items.find(i => i.id === current!.parentId) : undefined) {
    if (seen.has(current.id)) { break; }   // a loop written by hand; never follow it forever
    seen.add(current.id);
    chain.unshift(current);
  }
  return chain;
}

/** True when putting `childId` under `parentId` would make an item its own ancestor. */
export function wouldLoop(items: TreeItem[], childId: string, parentId: string): boolean {
  const seen = new Set<string>();
  for (let id: string | undefined = parentId; id && !seen.has(id); id = items.find(i => i.id === id)?.parentId) {
    if (id === childId) { return true; }
    seen.add(id);
  }
  return false;
}

/** An ID that no item has yet: "slime", "slime-2", "slime-3", ... */
export function uniqueId(items: TreeItem[], base: string): string {
  let id = base || 'item';
  for (let n = 2; items.some(i => i.id === id); n++) { id = `${base || 'item'}-${n}`; }
  return id;
}

/** The items with every parent before its children, keeping the order of brothers and sisters. */
export function depthFirst<T extends TreeItem>(items: T[]): T[] {
  const result: T[] = [];
  const known = new Set(items.map(i => i.id));
  const visit = (parentId: string | undefined) => {
    for (const item of items.filter(i => i.parentId === parentId)) {
      if (result.includes(item)) { continue; }
      result.push(item);
      visit(item.id);
    }
  };
  visit(undefined);
  // Items whose parent does not exist (or that are in a loop) go last, so nothing is ever dropped.
  for (const item of items) {
    if (!result.includes(item)) {
      if (item.parentId && !known.has(item.parentId)) { result.push(item); visit(item.id); }
    }
  }
  for (const item of items) { if (!result.includes(item)) { result.push(item); } }
  return result;
}

/**
 * Moves an item (with everything under it) next to or into another item.
 * @param targetId - The item it is dropped on; undefined moves it to the end of the top level.
 * @throws when an item is unknown or the move would put an item inside itself.
 */
export function moveItem<T extends TreeItem>(items: T[], id: string, targetId: string | undefined, position: DropPosition): void {
  const item = items.find(i => i.id === id);
  if (!item) { throw new Error(`Unknown item ${id}`); }
  if (targetId === id) { return; }
  const target = targetId === undefined ? undefined : items.find(i => i.id === targetId);
  if (targetId !== undefined && !target) { throw new Error(`Unknown item ${targetId}`); }

  const newParent = !target ? undefined : position === 'inside' ? target.id : target.parentId;
  if (newParent && wouldLoop(items, id, newParent)) { throw new Error('An item cannot be moved inside itself.'); }

  items.splice(items.indexOf(item), 1);
  if (newParent) { item.parentId = newParent; } else { delete item.parentId; }

  let index: number;
  if (!target) {
    index = items.length;
  } else if (position === 'inside') {
    // As the last child: after the target's last descendant in the list.
    const last = [...items].reverse().find(i => i === target || chainOf(items, i.id).includes(target));
    index = items.indexOf(last ?? target) + 1;
  } else {
    index = items.indexOf(target) + (position === 'after' ? 1 : 0);
  }
  items.splice(index, 0, item);
  // Keep the list in tree order, so the Markdown file reads top to bottom like the tree.
  const ordered = depthFirst(items);
  items.splice(0, items.length, ...ordered);
}

/** Moves an item one place up or down among its brothers and sisters. */
export function moveAmongSiblings<T extends TreeItem>(items: T[], id: string, direction: -1 | 1): void {
  const item = items.find(i => i.id === id);
  if (!item) { throw new Error(`Unknown item ${id}`); }
  const siblings = childrenOf(items, item.parentId);
  const neighbour = siblings[siblings.indexOf(item) + direction];
  if (!neighbour) { return; }
  moveItem(items, id, neighbour.id, direction < 0 ? 'before' : 'after');
}

/** Removes an item; its children move up to its own parent, where it was. */
export function removeItem<T extends TreeItem>(items: T[], id: string): void {
  const index = items.findIndex(i => i.id === id);
  if (index === -1) { throw new Error(`Unknown item ${id}`); }
  const [removed] = items.splice(index, 1);
  for (const child of items) {
    if (child.parentId === id) {
      if (removed.parentId) { child.parentId = removed.parentId; } else { delete child.parentId; }
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Changing an ID
// ---------------------------------------------------------------------------------------------

/** The longest ID a user can give; longer ones are hard to read and make long folder names. */
export const MAX_ID_LENGTH = 60;

/**
 * Turns what the user typed into an ID: lower case, spaces become hyphens.
 * "Health Bar " -> "health-bar".
 */
export function cleanId(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, '-');
}

/**
 * What is wrong with giving item `id` the ID `newId`, in words; undefined when it is fine.
 * IDs are lower-case letters and digits, joined by single hyphens or underscores, because they
 * also name folders (assets/<entity id>/) and must work on every computer.
 */
export function idProblem(items: TreeItem[], id: string, newId: string): string | undefined {
  if (!newId) { return 'An ID cannot be empty.'; }
  if (newId.length > MAX_ID_LENGTH) { return `An ID can be at most ${MAX_ID_LENGTH} characters long.`; }
  if (!/^[a-z0-9]+(?:[-_][a-z0-9]+)*$/.test(newId)) {
    return 'Use lower-case letters and digits, joined by single hyphens or underscores (for example health-bar).';
  }
  const other = items.find(i => i.id !== id && i.id.toLowerCase() === newId);
  if (other) { return `"${other.name}" already has the ID ${other.id}.`; }
  return undefined;
}

/**
 * Gives an item a new ID and moves the items inside it along (their Parent is the new ID).
 * @throws Error with idProblem's message when the new ID cannot be used.
 */
export function renameId(items: TreeItem[], id: string, newId: string): void {
  const item = items.find(i => i.id === id);
  if (!item) { throw new Error(`No item has the ID ${id}.`); }
  if (newId === id) { return; }
  const problem = idProblem(items, id, newId);
  if (problem) { throw new Error(problem); }
  item.id = newId;
  for (const child of items) {
    if (child.parentId === id) { child.parentId = newId; }
  }
}

/** True for the IDs Brikstep gives new items before they have a real name, such as "new-part-18" or "level-4". */
export function isPlaceholderId(id: string): boolean {
  return /^(new-(part|area|entity|level|item|event|quest)|level|ui-element|event|questchain|unnamed|item)(-\d+)?$/.test(id);
}
