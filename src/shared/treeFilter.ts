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
