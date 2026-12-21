// Tests for src/gdd/mergeProposal.ts: building a merge proposal, its buttons, and applying it.

import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import { createProposal, keepCurrent, useImported, addImported, applyProposal, readProposal, writeProposal } from "../gdd/mergeProposal";
import { createEmptyDesign, DesignDocument, Entity } from "../model/designDocument";
import { parseGdd, serializeGdd } from "../gdd/markdown";

function entity(id: string, name: string, extra: Partial<Entity> = {}): Entity {
  return { id, name, description: '', visualHints: [], animations: [], soundEffects: [], mechanics: {}, ...extra };
}

function design(changes: Partial<DesignDocument>): DesignDocument {
  return { ...createEmptyDesign(), ...changes };
}

function current(): DesignDocument {
  return design({
    name: 'Deprave', tone: 'Grim', designPillars: ['Atmosphere'],
    levels: [{ id: 'crypt', name: 'Crypt', music: 'Choir' }],
    entities: [entity('ghoul', 'Ghoul', { description: 'Eats the dead.', mechanics: { HP: 40 },
      conceptArt: { prompts: [{ value: 'a ghoul', chosen: true }], conceptImages: [], tPoses: [] },
      models: [{ value: 'assets/ghoul/model-1.glb', chosen: true }] })],
  });
}

const imports = [
  { source: 'notes-a.md', design: design({ tone: 'Cheerful', genre: 'Horror', designPillars: ['Atmosphere', 'Dread'],
      entities: [entity('g', 'ghoul', { description: 'A hungry corpse.', mechanics: { HP: 50, speed: 2 } }), entity('rat', 'Rat', { parentId: 'g' })] }) },
  { source: 'notes-b.md', design: design({ tone: 'Bleak', levels: [{ id: 'c', name: 'Crypt' }, { id: 'o', name: 'Ossuary', parentId: 'c' }] }) },
];

describe("merge proposals", () => {
  it("lists only the parts the imports add to, with the current text, every import and a proposed result", () => {
    const proposal = createProposal(current(), imports, 'game.gdd.md');
    const keys = proposal.sections.map(s => s.key);
    assert.deepEqual(keys, ['designPillars', 'genre', 'tone', 'level:o', 'entity:ghoul', 'entity:rat']);
    const tone = proposal.sections.find(s => s.key === 'tone')!;
    assert.equal(tone.current, 'Grim');
    assert.deepEqual(tone.imported.map(i => [proposal.sources[i.source].file, i.value]), [['notes-a.md', 'Cheerful'], ['notes-b.md', 'Bleak']]);
    assert.equal(tone.proposed, 'Grim', 'a real difference keeps the current text until the user decides');
    assert.equal(proposal.sections.find(s => s.key === 'genre')!.proposed, 'Horror', 'an empty field is filled in');
    assert.equal(proposal.sections.find(s => s.key === 'designPillars')!.proposed, 'Atmosphere\nDread');
    assert.ok(!keys.includes('name'), 'the imports say nothing new about the name');
    assert.ok(!keys.includes('level:crypt'), 'the crypt is the same in the import');
    const ossuary = proposal.sections.find(s => s.key === 'level:o')!;
    assert.equal(ossuary.current, '');
    assert.match(ossuary.proposed, /### Ossuary[\s\S]*\*\*Parent:\*\* crypt/);
    const ghoul = proposal.sections.find(s => s.key === 'entity:ghoul')!;
    assert.ok(!ghoul.current.includes('Concept art'), 'concept art is left out of the proposal');
    assert.match(ghoul.proposed, /- speed: 2/);
    assert.equal(readProposal(writeProposal(proposal)).sections.length, proposal.sections.length);
  });

  it("Keep Current, Use Imported and Add Imported change the proposed value", () => {
    const proposal = createProposal(current(), imports, 'game.gdd.md');
    const tone = proposal.sections.find(s => s.key === 'tone')!;
    useImported(tone, 1);
    assert.equal(tone.proposed, 'Bleak');
    addImported(tone, 0);
    assert.equal(tone.proposed, 'Bleak\n\nCheerful');
    addImported(tone, 0);
    assert.equal(tone.proposed, 'Bleak\n\nCheerful', 'adding the same text twice adds it once');
    keepCurrent(tone);
    assert.equal(tone.proposed, 'Grim');

    const ghoul = proposal.sections.find(s => s.key === 'entity:ghoul')!;
    keepCurrent(ghoul);
    addImported(ghoul, 0);
    assert.match(ghoul.proposed, /Eats the dead\./, 'Add keeps the current description');
    assert.match(ghoul.proposed, /- HP: 40/);
    assert.match(ghoul.proposed, /- speed: 2/, 'Add adds new mechanics');
    useImported(ghoul, 0);
    assert.match(ghoul.proposed, /A hungry corpse\./);
  });

  it("Apply writes only what changes, keeps concept art and later edits, and gives a valid document", () => {
    const proposal = createProposal(current(), imports, 'game.gdd.md');
    useImported(proposal.sections.find(s => s.key === 'tone')!, 0);
    useImported(proposal.sections.find(s => s.key === 'entity:ghoul')!, 0);
    const doc = current();
    doc.pitch = 'Written after the import.';
    const changes = applyProposal(doc, proposal);
    assert.ok(changes.includes('Tone') && changes.includes('Entity: Ghoul'));
    assert.equal(doc.tone, 'Cheerful');
    assert.equal(doc.pitch, 'Written after the import.');
    assert.equal(doc.genre, 'Horror');
    const ghoul = doc.entities.find(e => e.id === 'ghoul')!;
    assert.equal(ghoul.description, 'A hungry corpse.');
    assert.equal(ghoul.conceptArt?.prompts[0].value, 'a ghoul');
    assert.equal(ghoul.models?.[0].value, 'assets/ghoul/model-1.glb');
    assert.equal(doc.entities.find(e => e.name === 'Rat')!.parentId, 'ghoul');
    assert.ok(doc.levels.some(l => l.name === 'Ossuary' && l.parentId === 'crypt'));
    const text = serializeGdd(doc);
    assert.equal(serializeGdd(parseGdd(text)), text);
  });

  it("an emptied entity is not added, and a broken proposed value names its part", () => {
    const proposal = createProposal(current(), imports, 'game.gdd.md');
    proposal.sections.find(s => s.key === 'entity:rat')!.proposed = '';
    const doc = current();
    applyProposal(doc, proposal);
    assert.ok(!doc.entities.some(e => e.name === 'Rat'));

    proposal.sections.find(s => s.key === 'entity:ghoul')!.proposed = 'not a heading';
    assert.throws(() => applyProposal(current(), proposal), /Entity: Ghoul/);
  });
});

describe("merge proposals with UI elements", () => {
  it("proposes a new UI element inside an existing one and applies it", () => {
    const current = createEmptyDesign();
    current.ui = [{ id: 'hud', name: 'HUD', kind: 'HUD' }];
    const imported = createEmptyDesign();
    imported.ui = [{ id: 'x', name: 'HUD' }, { id: 'y', name: 'Mana bar', parentId: 'x', visualHints: ['blue'] }];
    const proposal = createProposal(current, [{ source: 'notes.md', design: imported }], 'game.gdd.md');
    assert.deepEqual(proposal.sections.map(s => [s.key, s.label]), [['ui:y', 'UI: HUD / Mana bar']]);
    useImported(proposal.sections[0], 0);
    applyProposal(current, proposal);
    assert.deepEqual(current.ui, [{ id: 'hud', name: 'HUD', kind: 'HUD' }, { id: 'y', name: 'Mana bar', parentId: 'hud', visualHints: ['blue'] }]);
  });
});

describe("merge proposals with nested items", () => {
  // The parent of a nested item is not part of its own block, which once made merging lose the item itself.
  const nested = (): DesignDocument => design({
    ui: [{ id: 'hud', name: 'HUD' }, { id: 'bar', name: 'Health bar', parentId: 'hud', description: 'Shows health.', visualHints: ['red'] }],
    levels: [{ id: 'crypt', name: 'Crypt' }, { id: 'gate', name: 'Gate', parentId: 'crypt', description: 'Iron bars.', properties: { Light: 'dim' } }],
    entities: [entity('enemy', 'Enemy'), entity('rat', 'Rat', { parentId: 'enemy', mechanics: { HP: 4 } })],
  });

  it("Add Imported merges into a nested level, UI element and entity, keeping their ID, parent and content", () => {
    const imported = design({
      ui: [{ id: 'h', name: 'HUD' }, { id: 'b', name: 'Health bar', parentId: 'h', kind: 'Bar', visualHints: ['Red', 'glowing'] }],
      levels: [{ id: 'c', name: 'Crypt' }, { id: 'g', name: 'Gate', parentId: 'c', music: 'Drums', description: 'A wooden door.', properties: { Climate: 'cold' } }],
      entities: [entity('e', 'Enemy'), entity('r', 'Rat', { parentId: 'e', mechanics: { speed: 2 } })],
    });
    const proposal = createProposal(nested(), [{ source: 'notes.md', design: imported }], 'game.gdd.md');
    assert.deepEqual(proposal.sections.map(s => s.key), ['ui:bar', 'level:gate', 'entity:rat']);
    for (const section of proposal.sections) {
      keepCurrent(section);
      addImported(section, 0);
      const once = section.proposed;
      addImported(section, 0);
      assert.equal(section.proposed, once, `${section.key}: adding twice changes nothing more`);
    }
    const doc = nested();
    applyProposal(doc, proposal);
    assert.deepEqual(doc.ui, [{ id: 'hud', name: 'HUD' }, { id: 'bar', name: 'Health bar', parentId: 'hud', kind: 'Bar', description: 'Shows health.', visualHints: ['red', 'glowing'] }]);
    assert.deepEqual(doc.levels, [{ id: 'crypt', name: 'Crypt' }, { id: 'gate', name: 'Gate', parentId: 'crypt', music: 'Drums', description: 'Iron bars.', properties: { Light: 'dim', Climate: 'cold' } }]);
    assert.deepEqual(doc.entities, [entity('enemy', 'Enemy'), entity('rat', 'Rat', { parentId: 'enemy', mechanics: { HP: 4, speed: 2 } })]);
  });

  it("leaves out nested items the import says nothing new about, but lists real differences", () => {
    const lessSaid = design({
      ui: [{ id: 'h', name: 'HUD' }, { id: 'b', name: 'Health bar', parentId: 'h', visualHints: ['Red'] }],
      levels: [{ id: 'c', name: 'Crypt' }, { id: 'g', name: 'Gate', parentId: 'c', description: 'iron bars.' }],
      entities: [entity('e', 'Enemy'), entity('r', 'Rat', { parentId: 'e' })],
    });
    assert.deepEqual(createProposal(nested(), [{ source: 'notes.md', design: lessSaid }], 'game.gdd.md').sections, []);
    lessSaid.levels[1].description = 'A wooden door.';
    assert.deepEqual(createProposal(nested(), [{ source: 'notes.md', design: lessSaid }], 'game.gdd.md').sections.map(s => s.key), ['level:gate']);
  });
});

describe("merge proposals with entity parents", () => {
  const notes = [{ source: 'notes.md', design: design({ entities: [entity('e', 'Enemy'), entity('r', 'Rat', { parentId: 'e' })] }) }];

  it("proposes the parent an import gives to an entity that has none, also with Add Imported", () => {
    const doc = design({ entities: [entity('rat', 'Rat', { mechanics: { HP: 4 } }), entity('enemy', 'Enemy')] });
    const proposal = createProposal(doc, notes, 'game.gdd.md');
    assert.deepEqual(proposal.sections.map(s => s.key), ['entity:rat']);
    const proposed = proposal.sections[0].proposed;
    keepCurrent(proposal.sections[0]);
    addImported(proposal.sections[0], 0);
    assert.equal(proposal.sections[0].proposed, proposed);
    applyProposal(doc, proposal);
    assert.deepEqual(doc.entities, [entity('enemy', 'Enemy'), entity('rat', 'Rat', { parentId: 'enemy', mechanics: { HP: 4 } })]);
  });

  it("lists a different parent but keeps the current one until the user chooses", () => {
    const doc = design({ entities: [entity('animal', 'Animal'), entity('rat', 'Rat', { parentId: 'animal' }), entity('enemy', 'Enemy')] });
    const proposal = createProposal(doc, notes, 'game.gdd.md');
    const section = proposal.sections[0];
    assert.deepEqual(proposal.sections.map(s => s.key), ['entity:rat']);
    assert.equal(section.proposed, section.current);
    addImported(section, 0);
    assert.equal(section.proposed, section.current, 'Add only fills in what is empty');
    useImported(section, 0);
    applyProposal(doc, proposal);
    assert.equal(doc.entities.find(e => e.id === 'rat')!.parentId, 'enemy');
  });

  it("does not list an entity when the import gives the same parent, or none", () => {
    const doc = design({ entities: [entity('enemy', 'Enemy'), entity('rat', 'Rat', { parentId: 'enemy' })] });
    assert.deepEqual(createProposal(doc, notes, 'game.gdd.md').sections, []);
    assert.deepEqual(createProposal(doc, [{ source: 'n', design: design({ entities: [entity('r', 'Rat')] }) }], 'game.gdd.md').sections, []);
  });
});
