// Tests for src/gdd/merge.ts: adding an imported design document to an existing one without losing anything.

import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import { mergeDesign } from "../gdd/merge";
import { createEmptyDesign, DesignDocument, Entity } from "../model/designDocument";
import { createPreset } from "../model/presets";
import { parseGdd, serializeGdd } from "../gdd/markdown";

function entity(id: string, name: string, extra: Partial<Entity> = {}): Entity {
  return { id, name, description: '', visualHints: [], animations: [], soundEffects: [], mechanics: {}, ...extra };
}

function design(changes: Partial<DesignDocument>): DesignDocument {
  return { ...createEmptyDesign(), ...changes };
}

describe("mergeDesign", () => {
  it("fills empty fields, keeps identical ones and adds new list items", () => {
    const target = design({ name: 'Deprave', tone: 'Grim', designPillars: ['Atmosphere'] });
    const summary = mergeDesign(target, design({ name: 'Other name', pitch: 'A dark game', tone: ' grim ', designPillars: ['atmosphere', 'Choice'] }));
    assert.equal(target.name, 'Deprave');
    assert.equal(target.pitch, 'A dark game');
    assert.equal(target.tone, 'Grim');
    assert.deepEqual(target.designPillars, ['Atmosphere', 'Choice']);
    assert.deepEqual(summary.filled, ['Pitch']);
    assert.deepEqual(summary.added, ['Design pillars: 1 item']);
    assert.equal(summary.conflicts.length, 0);
  });

  it("fills the name only when the document has none", () => {
    const target = createEmptyDesign();
    mergeDesign(target, design({ name: 'Deprave' }));
    assert.equal(target.name, 'Deprave');
  });

  it("takes the longer text when it contains the current one, and reports a real difference as a conflict", () => {
    const target = design({ genre: 'Horror', tone: 'Grim' });
    const summary = mergeDesign(target, design({ genre: 'Horror adventure', tone: 'Cheerful' }));
    assert.equal(target.genre, 'Horror adventure');
    assert.equal(target.tone, 'Grim');
    assert.equal(summary.conflicts.length, 1);
    assert.equal(summary.conflicts[0].label, 'Tone');
  });

  it("matches levels by name inside the same parent, adds new ones and fills empty music", () => {
    const target = design({ levels: [
      { id: 'crypt', name: 'Crypt' }, { id: 'gate', name: 'Gate', parentId: 'crypt' },
      { id: 'tower-x', name: 'Tower top' },
    ] });
    const summary = mergeDesign(target, design({ levels: [
      { id: 'c', name: 'crypt', music: 'Choir' },
      { id: 'g', name: 'Gate', parentId: 'c', description: 'Iron bars' },
      { id: 'o', name: 'Ossuary', parentId: 'c' },
      { id: 't', name: 'Tower' },
      // Same name as an area of the crypt, but somewhere else: a different place.
      { id: 'g2', name: 'Gate', parentId: 't' },
    ] }));
    assert.deepEqual(target.levels.map(l => `${l.name}<${l.parentId ?? ''}`), ['Crypt<', 'Gate<crypt', 'Ossuary<crypt', 'Tower top<', 'Tower<', 'Gate<t']);
    assert.equal(target.levels[0].music, 'Choir');
    assert.equal(target.levels[1].description, 'Iron bars');
    assert.ok(summary.added.includes('Level "Ossuary"'));
    assert.ok(summary.added.includes('Level "Tower"'));
  });

  it("merges matching entities, adds new ones with unique IDs and maps their parents", () => {
    const target = design({ entities: [entity('ghoul', 'Ghoul', { mechanics: { HP: 10 } }), entity('enemy', 'Bandit')] });
    const summary = mergeDesign(target, design({ entities: [
      entity('enemy', 'Monster'),
      entity('ghoul-x', 'ghoul', { description: 'Eats the dead', mechanics: { HP: 12, speed: 2 }, animations: ['claw'], parentId: 'enemy' }),
    ] }));
    const monster = target.entities.find(e => e.name === 'Monster')!;
    const ghoul = target.entities.find(e => e.name === 'Ghoul')!;
    assert.equal(monster.id, 'enemy-2', 'the imported ID was taken by another entity');
    assert.equal(ghoul.parentId, 'enemy-2', 'the parent link follows the new ID');
    assert.equal(ghoul.description, 'Eats the dead');
    assert.deepEqual(ghoul.mechanics, { HP: 10, speed: 2 });
    assert.deepEqual(ghoul.animations, ['claw']);
    assert.deepEqual(summary.conflicts.map(c => c.label), ['Mechanic "HP" of Ghoul']);
  });

  it("never creates a parent loop", () => {
    const target = design({ entities: [entity('a', 'A', { parentId: 'b' }), entity('b', 'B')] });
    mergeDesign(target, design({ entities: [entity('a', 'A'), entity('b', 'B', { parentId: 'a' })] }));
    assert.equal(target.entities.find(e => e.id === 'b')!.parentId, undefined);
  });

  it("adds unknown sections once and ignores imported concept art", () => {
    const target = createEmptyDesign();
    const imported = design({ extraSections: ['## Notes\n\nKeep it short.'], entities: [entity('x', 'X', { conceptArt: { prompts: [{ value: 'p', chosen: true }], conceptImages: [], tPoses: [] } })] });
    mergeDesign(target, imported);
    mergeDesign(target, imported);
    assert.deepEqual(target.extraSections, ['## Notes\n\nKeep it short.']);
    assert.equal(target.entities[0].conceptArt, undefined);
  });

  it("leaves a valid document behind when merging every preset into another", () => {
    const target = createPreset('Platformer');
    for (const name of ['Action RPG', 'Roguelike', 'Narrative adventure']) {
      mergeDesign(target, createPreset(name));
    }
    const text = serializeGdd(target);
    assert.equal(serializeGdd(parseGdd(text)), text);
  });
});
