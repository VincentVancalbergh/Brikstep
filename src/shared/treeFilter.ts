/**
 * Searching a tree of items (such as the entities) on text, for tabs that show many of them.
 * Runs inside the webviews, so it uses nothing from Node or VS Code.
 */

import { chainOf } from '../model/tree';

/** What is needed to search one item of a tree: its place in the tree and the text to search in. */
export interface SearchItem {
  id: string;
  name: string;
  parentId?: string;
  /** The entity's type, when it has one. */
  type?: string;
  /** Everything a search looks in, such as the name, ID, type and description. */
  text: string;
}

/**
 * The IDs of the items that contain every word of the search (upper or lower case does not matter);
 * an empty search finds everything. With `withChildren`, everything inside a found item is included
 * too, however deep.
 */
export function findInTree(items: SearchItem[], search: string, withChildren: boolean): Set<string> {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const found = new Set(items.filter(i => words.every(w => i.text.toLowerCase().includes(w))).map(i => i.id));
  if (!withChildren || words.length === 0) { return found; }
  // chainOf gives an item with everything around it, so one found item in the chain is enough.
  return new Set(items.filter(i => chainOf(items, i.id).some(a => found.has(a.id))).map(i => i.id));
}

/** One line of a tree of which only some items are shown. */
export interface TreeRow {
  item: SearchItem;
  /** How far to indent it: the number of shown items around it. */
  depth: number;
  /** The names of the items between it and the nearest shown item around it, outermost first. */
  hiddenAround: string[];
}

/** The lines of the tree for the items in `shown`, in the order of `items` (which is tree order). */
export function treeRows(items: SearchItem[], shown: Set<string>): TreeRow[] {
  return items.filter(i => shown.has(i.id)).map(item => {
    const around = chainOf(items, item.id).slice(0, -1);
    const nearest = around.map(a => shown.has(a.id)).lastIndexOf(true);
    return { item, depth: around.filter(a => shown.has(a.id)).length, hiddenAround: around.slice(nearest + 1).map(a => a.name) };
  });
}

/**
 * For every item that has some of the `wanted` items inside it, at any depth: the IDs of those.
 * The 3D Entities tab uses it to find the groups that hold 3D entities.
 */
export function wantedInside(items: SearchItem[], wanted: Set<string>): Map<string, string[]> {
  const inside = new Map<string, string[]>();
  for (const item of items.filter(i => wanted.has(i.id))) {
    for (const around of chainOf(items, item.id).slice(0, -1)) {
      inside.set(around.id, [...inside.get(around.id) ?? [], item.id]);
    }
  }
  return inside;
}
