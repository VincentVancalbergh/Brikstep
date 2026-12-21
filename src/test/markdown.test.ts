/**
 * Tests for src/gdd/markdown.ts, which reads and writes the design document as Markdown.
 * The most important property is the round trip: writing a document and reading it back
 * must give the same document, so editing in the UI never changes or loses anything.
 */

import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { parseGdd, serializeGdd, UNTITLED } from '../gdd/markdown';
import { createEmptyDesign, DesignDocument } from '../model/designDocument';
import { createPreset, presetNames } from '../model/presets';
import { GDD_SECTIONS } from '../model/fields';
import { GddParseError } from '../errors';

/** A document that uses every feature of the format. */
function fullDesign(): DesignDocument {
  const doc = createEmptyDesign();
  doc.name = 'Slime Kingdom';
  doc.pitch = 'A slime builds a kingdom.\n\n# This line starts with a hash but is not a heading.';
  doc.coreLoop = 'Absorb, grow, build.';
  doc.designPillars = ['Readable difficulty', 'Exploration over combat'];
  doc.genre = 'Platformer';
  doc.multiplayerModel = 'Singleplayer';
  doc.ui = [
    { id: 'main-menu', name: 'Main menu', kind: 'Menu', description: 'Start, options, quit.' },
    { id: 'start', name: 'Start', parentId: 'main-menu', kind: 'Button', visualHints: ['green', 'round'], properties: { Action: 'new game' } },
    { id: 'hud', name: 'HUD' },
    { id: 'health-bar', name: 'Health bar', parentId: 'hud', properties: { Position: 'top left' } },
  ];
  doc.levels = [
    { id: 'forest', name: 'Forest', kind: 'Level', music: 'forest-theme', description: 'Tall trees.\n\nSecond paragraph.', properties: { Climate: 'damp', enemies: 3 } },
    { id: 'clearing', name: 'Clearing', parentId: 'forest' },
    { id: 'cave', name: 'Cave', parentId: 'clearing', music: 'cave-drips' },
    { id: 'deep-cave', name: 'Deep cave', parentId: 'cave' },
    { id: 'deeper', name: 'Deeper', parentId: 'deep-cave' },
    { id: 'deepest', name: 'Deepest', parentId: 'deeper' },
    { id: 'castle', name: 'Castle' },
  ];
  doc.entities = [
    { id: 'player', name: 'Player', description: 'The slime.', visualHints: ['green', 'shiny'], animations: ['idle', 'jump'],
      soundEffects: ['squish'], mechanics: { HP: 100, speed: 'fast' }, visualType: '3D',
      conceptArt: {
        prompts: [{ value: 'a green slime', chosen: false }, { value: 'a shiny green slime with a crown', chosen: true }],
        conceptImages: [{ value: 'assets/player/concept-1.png', chosen: true }, { value: 'assets/player/concept 2.png', chosen: false }],
        crop: { x: 10, y: 20, width: 300, height: 600 },
        tPoses: [],
      },
      models: [{ value: 'assets/player/model-1.glb', chosen: false }, { value: '../old art/slime (final).glb', chosen: true }] },
    { id: 'king', name: 'Slime King', description: '', visualHints: [], animations: [], soundEffects: [], mechanics: {}, parentId: 'player' },
  ];
  doc.globalSystems = ['Absorption'];
  doc.scopeAndMilestones = 'Ten levels.';
  return doc;
}

describe('serializeGdd and parseGdd', () => {
  // Protects the basic round trip for a new, empty document.
  it('round-trips an empty design', () => {
    const doc = createEmptyDesign();
    assert.deepEqual(parseGdd(serializeGdd(doc)), doc);
  });

  // Protects every preset: applying a preset and saving must not change it.
  it('round-trips every preset', () => {
    for (const name of presetNames()) {
      const doc = createPreset(name);
      const text = serializeGdd(doc);
      assert.deepEqual(parseGdd(text), doc, `preset ${name}`);
      assert.equal(serializeGdd(parseGdd(text)), text, `preset ${name} text`);
    }
  });

  // Protects the full format: nested areas, the entity tree, concept art, mechanics and escaped '#' lines.
  it('round-trips a document that uses every feature', () => {
    const doc = fullDesign();
    const text = serializeGdd(doc);
    assert.deepEqual(parseGdd(text), doc);
    assert.equal(serializeGdd(parseGdd(text)), text);
  });

  // Protects the heading order promised in the README.
  it('writes the sections in README order', () => {
    const text = serializeGdd(createEmptyDesign());
    const headings = text.split('\n').filter(l => l.startsWith('## ')).map(l => l.slice(3));
    assert.deepEqual(headings, GDD_SECTIONS.map(s => s.heading));
    assert.ok(text.startsWith(`# ${UNTITLED}\n`));
  });

  // Protects the readable format of concept art: checkboxes and Markdown images.
  it('writes concept art as checklists with Markdown images', () => {
    const text = serializeGdd(fullDesign());
    assert.ok(text.includes('- [x] a shiny green slime with a crown'));
    assert.ok(text.includes('- [x] ![Concept 1](assets/player/concept-1.png)'));
    assert.ok(text.includes('- [ ] ![Concept 2](<assets/player/concept 2.png>)'));
    assert.ok(text.includes('- **Area:** 10, 20, 300, 600'));
    assert.ok(text.includes('\\# This line starts with a hash'));
  });

  // Protects manual edits: sections Brikstep does not know are kept and written back.
  it('keeps unknown sections', () => {
    const text = serializeGdd(createEmptyDesign()) + '\n## My notes\n\nRemember the boss fight.\n';
    const doc = parseGdd(text);
    assert.deepEqual(doc.extraSections, ['## My notes\n\nRemember the boss fight.']);
    assert.ok(serializeGdd(doc).endsWith('## My notes\n\nRemember the boss fight.\n'));
  });

  // Protects hand-written documents: headings in any case, missing sections, '*' bullets and wrapped items.
  it('accepts reasonable hand-written variations', () => {
    const doc = parseGdd([
      '# My Game', '',
      '## design pillars', '* Fast', '* Fair and', '  readable', '',
      '## Entities', '### Big Slime', '#### Description', 'Large.',
    ].join('\n'));
    assert.equal(doc.name, 'My Game');
    assert.deepEqual(doc.designPillars, ['Fast', 'Fair and readable']);
    assert.equal(doc.entities[0].id, 'big-slime');
    assert.equal(doc.entities[0].description, 'Large.');
    assert.equal(doc.pitch, '');
  });
});

describe('parseGdd errors', () => {
  /** Checks that parsing fails with a GddParseError whose message matches. */
  function fails(text: string, pattern: RegExp): void {
    assert.throws(() => parseGdd(text), (e: unknown) => e instanceof GddParseError && pattern.test(e.message));
  }

  // Protects against silently reading a file that is not a design document.
  it('requires a title', () => fails('## Engine\n\nGodot\n', /no title/));

  // Protects against dropping text written in a place that has no field.
  it('rejects text directly under Levels', () => fails('# G\n\n## Levels\n\nsome text\n', /Unexpected text.*line 5/));

  // Protects against typos in entity sub-headings being lost.
  it('rejects unknown headings under an entity', () => fails('# G\n\n## Entities\n\n### A\n\n#### Descripton\n', /Unknown heading "Descripton"/));

  // Protects the entity tree.
  it('rejects duplicate IDs and unknown parents', () => {
    fails('# G\n\n## Entities\n\n### A\n\n- **ID:** a\n\n### B\n\n- **ID:** a\n', /Two entities have the ID "a"/);
    fails('# G\n\n## Entities\n\n### A\n\n- **ID:** a\n- **Parent:** ghost\n', /unknown Parent "ghost"/);
  });

  // Protects the "one choice per step" rule.
  it('rejects two ticked options', () => {
    fails('# G\n\n## Entities\n\n### A\n\n#### Concept art\n\n##### Prompts\n\n- [x] one\n- [x] two\n', /Only one item can be ticked/);
  });

  // Protects the visual type list.
  it('rejects an unknown type', () => fails('# G\n\n## Entities\n\n### A\n\n- **Type:** Hologram\n', /Unknown type "Hologram"/));
  it('reads the Type that older files call Visual type, and writes it as Type', () => {
    const doc = parseGdd('# G\n\n## Entities\n\n### Enemies\n\n- **ID:** enemies\n- **Visual type:** None\n\n### Bat\n\n- **ID:** bat\n- **Parent:** enemies\n- **Visual type:** 3D\n');
    assert.deepEqual(doc.entities.map(e => e.visualType), ['None', '3D']);
    const text = serializeGdd(doc);
    assert.match(text, /- \*\*Type:\*\* None/);
    assert.doesNotMatch(text, /Visual type/);
  });
});

describe("older level format", () => {
  it("reads levels with nested area headings as a flat tree", () => {
    const doc = parseGdd([
      '# Game', '', '## Levels', '',
      '### Forest', '', '- **Music:** theme', '',
      '#### Clearing', '',
      '##### Cave', '', '- **Music:** drips', '',
      '#### Clearing', '',
      '### Castle', '',
    ].join('\n'));
    assert.deepEqual(doc.levels.map(l => [l.id, l.name, l.parentId, l.music]), [
      ['forest', 'Forest', undefined, 'theme'],
      ['clearing', 'Clearing', 'forest', undefined],
      ['cave', 'Cave', 'clearing', 'drips'],
      ['clearing-2', 'Clearing', 'forest', undefined],
      ['castle', 'Castle', undefined, undefined],
    ]);
  });

  it("reports a level that is inside itself", () => {
    assert.throws(() => parseGdd('# G\n\n## Levels\n\n### A\n\n- **ID:** a\n- **Parent:** b\n\n### B\n\n- **ID:** b\n- **Parent:** a\n'), /inside itself/);
  });
});

describe("headings", () => {
  it("reads a bare '#' as a title without a name, and keeps a '#' inside a word", () => {
    assert.equal(parseGdd('#\n\n## Engine\n\nGodot\n').name, '');
    assert.equal(parseGdd('# Game ##\n').name, 'Game');
    assert.equal(parseGdd('# C# Quest\n\n## Engine\n\nUnity\n').name, 'C# Quest');
    const doc = parseGdd('# G\n\n## Engine\n\n#hashtag is text, not a heading\n');
    assert.equal(doc.engine, '#hashtag is text, not a heading');
  });
});

describe("UI tree", () => {
  it("reads the old Menus and HUD lists as a UI tree", () => {
    const doc = parseGdd('# Game\n\n## UI\n\n### Menus\n\n- Main menu\n- Pause menu\n\n### HUD\n\n- Health bar\n');
    assert.deepEqual(doc.ui.map(u => [u.id, u.name, u.parentId ?? '', u.kind]), [
      ['menus', 'Menus', '', 'Menus'], ['main-menu', 'Main menu', 'menus', 'Menu'], ['pause-menu', 'Pause menu', 'menus', 'Menu'],
      ['hud', 'HUD', '', 'HUD'], ['health-bar', 'Health bar', 'hud', 'HUD element'],
    ]);
    // Written back in the new form, and read again the same.
    assert.deepEqual(parseGdd(serializeGdd(doc)).ui, doc.ui);
  });

  it("reads a UI element named Menus that has an ID as a normal element", () => {
    const doc = parseGdd('# Game\n\n## UI\n\n### Menus\n\n- **ID:** menus\n- **Kind:** Group\n');
    assert.deepEqual(doc.ui, [{ id: 'menus', name: 'Menus', kind: 'Group' }]);
  });

  it("names the line of a UI element with an unknown parent", () => {
    assert.throws(() => parseGdd('# Game\n\n## UI\n\n### Start\n\n- **ID:** start\n- **Parent:** nowhere\n'), /unknown Parent "nowhere".*|line 7/);
  });
});
