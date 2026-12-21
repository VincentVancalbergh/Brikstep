// Tests for src/shared/treeFilter.ts: the search box of the 3D Entities tab.

import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { SearchItem, findInTree, treeRows, wantedInside } from '../shared/treeFilter';

const item = (id: string, text: string, parentId?: string): SearchItem => ({ id, name: id, text, parentId });
const items = [
  item('undead', 'Undead None'), item('ghoul', 'Ghoul 3D hungry corpse', 'undead'), item('claw', 'Claw 3D', 'ghoul'),
  item('wolf', 'Wolf 3D grey beast'), item('wolf-king', 'Wolf king 3D', 'wolf'),
];
const find = (search: string, withChildren = false) => [...findInTree(items, search, withChildren)];

describe('findInTree', () => {
  it('finds items that contain every word, and everything when the search is empty', () => {
    assert.deepEqual(find('WOLF'), ['wolf', 'wolf-king']);
    assert.deepEqual(find('king  wolf'), ['wolf-king']);
    assert.deepEqual(find('dragon', true), []);
    assert.equal(find('  ').length, items.length);
  });

  it('adds what is inside the found items, at any depth, only when asked', () => {
    assert.deepEqual(find('undead'), ['undead']);
    assert.deepEqual(find('undead', true), ['undead', 'ghoul', 'claw']);
    assert.deepEqual(find('claw', true), ['claw'], 'not the items around it');
  });

  it('gives tree lines for the shown items, naming what is hidden around them', () => {
    const rows = (ids: string[]) => treeRows(items, new Set(ids)).map(r => [r.item.id, r.depth, r.hiddenAround.join('/')]);
    assert.deepEqual(rows(['undead', 'ghoul', 'claw', 'wolf']), [['undead', 0, ''], ['ghoul', 1, ''], ['claw', 2, ''], ['wolf', 0, '']]);
    assert.deepEqual(rows(['claw']), [['claw', 0, 'undead/ghoul']]);
    assert.deepEqual(rows(['undead', 'claw']), [['undead', 0, ''], ['claw', 1, 'ghoul']]);
  });

  it('knows which wanted items are inside each item, at any depth', () => {
    assert.deepEqual([...wantedInside(items, new Set(['claw', 'ghoul', 'wolf']))], [['undead', ['ghoul', 'claw']], ['ghoul', ['claw']]]);
  });

  it('survives a loop of parents', () => {
    assert.equal(findInTree([item('a', 'a', 'b'), item('b', 'b', 'a')], 'a', true).size, 2);
  });
});
