// Tests for src/model/tree.ts: moving, reordering and removing items in the level and entity trees.

import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import { moveItem, moveAmongSiblings, removeItem, depthFirst, chainOf, TreeItem } from "../model/tree";

/** a, b (b1, b2 (b2x)), c */
function items(): TreeItem[] {
  return [
    { id: 'a', name: 'A' },
    { id: 'b', name: 'B' },
    { id: 'b1', name: 'B1', parentId: 'b' },
    { id: 'b2', name: 'B2', parentId: 'b' },
    { id: 'b2x', name: 'B2x', parentId: 'b2' },
    { id: 'c', name: 'C' },
  ];
}

/** "id<parent" for every item, in list order. */
function shape(list: TreeItem[]): string[] {
  return list.map(i => `${i.id}<${i.parentId ?? ''}`);
}

describe("tree helpers", () => {
  it("moves an item before or after another, taking everything inside it along", () => {
    const list = items();
    moveItem(list, 'b', 'a', 'before');
    assert.deepEqual(shape(list), ['b<', 'b1<b', 'b2<b', 'b2x<b2', 'a<', 'c<']);
    moveItem(list, 'a', 'c', 'after');
    assert.deepEqual(shape(list), ['b<', 'b1<b', 'b2<b', 'b2x<b2', 'c<', 'a<']);
  });

  it("moves an item inside another, as its last child, and next to an item at another depth", () => {
    const list = items();
    moveItem(list, 'c', 'b', 'inside');
    assert.deepEqual(shape(list), ['a<', 'b<', 'b1<b', 'b2<b', 'b2x<b2', 'c<b']);
    moveItem(list, 'a', 'b2x', 'before');
    assert.deepEqual(shape(list), ['b<', 'b1<b', 'b2<b', 'a<b2', 'b2x<b2', 'c<b']);
    moveItem(list, 'b2', undefined, 'after');
    assert.deepEqual(shape(list), ['b<', 'b1<b', 'c<b', 'b2<', 'a<b2', 'b2x<b2']);
  });

  it("refuses to move an item inside itself", () => {
    const list = items();
    assert.throws(() => moveItem(list, 'b', 'b2x', 'inside'), /inside itself/);
    assert.throws(() => moveItem(list, 'b', 'b1', 'after'), /inside itself/);
    assert.deepEqual(shape(list), shape(items()));
  });

  it("moves up and down among brothers and sisters only", () => {
    const list = items();
    moveAmongSiblings(list, 'b2', -1);
    assert.deepEqual(shape(list), ['a<', 'b<', 'b2<b', 'b2x<b2', 'b1<b', 'c<']);
    moveAmongSiblings(list, 'b2', -1);   // already first: nothing changes
    assert.deepEqual(shape(list), ['a<', 'b<', 'b2<b', 'b2x<b2', 'b1<b', 'c<']);
    moveAmongSiblings(list, 'a', 1);
    assert.deepEqual(shape(list), ['b<', 'b2<b', 'b2x<b2', 'b1<b', 'a<', 'c<']);
  });

  it("removing an item moves its children to its parent", () => {
    const list = items();
    removeItem(list, 'b2');
    assert.deepEqual(shape(list), ['a<', 'b<', 'b1<b', 'b2x<b', 'c<']);
    removeItem(list, 'b');
    assert.deepEqual(shape(list), ['a<', 'b1<', 'b2x<', 'c<']);
  });

  it("puts parents before children and never loses items with a missing parent or a loop", () => {
    const list: TreeItem[] = [
      { id: 'child', name: 'Child', parentId: 'parent' },
      { id: 'parent', name: 'Parent' },
      { id: 'orphan', name: 'Orphan', parentId: 'gone' },
      { id: 'x', name: 'X', parentId: 'y' },
      { id: 'y', name: 'Y', parentId: 'x' },
    ];
    assert.deepEqual(depthFirst(list).map(i => i.id), ['parent', 'child', 'orphan', 'x', 'y']);
    assert.deepEqual(chainOf(list, 'child').map(i => i.id), ['parent', 'child']);
    assert.equal(chainOf(list, 'x').length, 2);
  });
});
