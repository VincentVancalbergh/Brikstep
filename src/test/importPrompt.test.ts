// Tests for src/gdd/importPrompt.ts: reading a model's imperfect answer without losing information.
// The broken answers below copy mistakes qwen2.5-coder:14b really made during testing.

import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import { buildImportPrompt, readImportAnswer, IMPORT_NOTES_HEADING } from "../gdd/importPrompt";
import { createEmptyDesign } from "../model/designDocument";
import { serializeGdd, parseGdd } from "../gdd/markdown";
import { AiError } from "../errors";

/** An empty design document as Markdown, with `changes` replacing a line. */
function answerWith(replace: [string, string][]): string {
  let text = serializeGdd({ ...createEmptyDesign(), name: 'Ember Hollow' });
  for (const [from, to] of replace) {
    assert.ok(text.includes(from), `test setup: "${from}" not found`);
    text = text.replace(from, to);
  }
  return text;
}

describe("readImportAnswer", () => {
  it("reads a correct answer, also inside a code block", () => {
    const text = answerWith([["## Tone\n", "## Tone\n\nEerie\n"]]);
    const read = readImportAnswer("Here you go:\n```markdown\n" + text + "\n```", 'notes.md');
    assert.equal(read.design.name, 'Ember Hollow');
    assert.equal(read.movedLines, 0);
  });

  it("moves lines that break the format into Import notes instead of failing", () => {
    const text = answerWith([
      ["## Levels\n", "## Levels\n\n### The Upper Shafts\n\n- **Music:** Dripping water\n\n#### Mine entrance\n\n- **Description:** Creaky wooden tunnels.\n"],
      ["## Global systems\n", "## Global systems\n\nLanterns run out of oil.\n"],
    ]);
    const read = readImportAnswer(text, 'notes.md');
    assert.equal(read.movedLines, 2);
    assert.equal(read.design.levels[0].music, 'Dripping water');
    assert.deepEqual(read.design.levels.filter(l => l.parentId === read.design.levels[0].id).map(l => l.name), ['Mine entrance']);
    const notes = read.design.extraSections!.find(s => s.includes(IMPORT_NOTES_HEADING))!;
    assert.ok(notes.includes('Creaky wooden tunnels.') && notes.includes('Lanterns run out of oil.'));
    // The rescued document is a valid design document.
    assert.ok(parseGdd(serializeGdd(read.design)));
  });

  it("removes copied template examples and placeholders", () => {
    const text = answerWith([
      ["## Tone\n", "## Tone\n\n<Tone, if the notes mention it>\n"],
      ["## Design pillars\n", "## Design pillars\n\n- Lonely\n- <Design pillars, if the notes mention it>\n"],
      ["## Levels\n", "## Levels\n\n### Example level\n\n### Tower\n\n- **Music:** <Music description, if the notes mention it>\n\n#### Example area\n"],
      ["## Entities\n", "## Entities\n\n### Example entity\n\n- **ID:** example-entity\n\n### Moth\n\n- **ID:** moth\n- **Parent:** example-entity\n\n#### Visual hints\n\n- <How it looks>\n- Dusty wings\n"],
    ]);
    const { design } = readImportAnswer(text + "\n## Notes\n\n- <Any other information that fits no heading>\n", 'notes.md');
    assert.equal(design.tone, '');
    assert.deepEqual(design.designPillars, ['Lonely']);
    assert.deepEqual(design.levels, [{ id: 'tower', name: 'Tower' }]);
    assert.equal(design.entities.length, 1);
    assert.equal(design.entities[0].parentId, undefined);
    assert.deepEqual(design.entities[0].visualHints, ['Dusty wings']);
    assert.equal(design.extraSections, undefined);
  });

  it("gives up with a friendly error when the answer is not a design document at all", () => {
    assert.throws(() => readImportAnswer("Sorry, I cannot help with that.", 'notes.md'), AiError);
  });
});

describe("buildImportPrompt", () => {
  it("contains the rules, the template and the notes, and says which part it is", () => {
    const prompt = buildImportPrompt('Lanterns everywhere.', 'design/notes.md', 2, 3);
    assert.ok(prompt.includes('part 2 of 3 of the file "design/notes.md"'));
    assert.ok(prompt.includes('## Entities'));
    assert.ok(prompt.includes('<Tone, if the notes mention it>'));
    assert.ok(prompt.endsWith('Lanterns everywhere.'));
  });
});

describe("readImportAnswer with a real answer from Claude Opus", () => {
  // Pieces of an answer that once failed on its first line, a bare "#" because the notes named no game.
  const answer = [
    '#', '',
    '## Pitch and core loop', '', '### Pitch', '', '### Core loop', '',
    '## Engine', '', 'Godot', '',
    '## Levels', '',
    '### Paradiso', '', '- **ID:** paradiso', '- **Kind:** Realm', '',
    '#### Properties', '', '- Reference: https://100daysofdante.com/the-9-levels-of-paradise/', '',
    '### Ninth Sphere - Primum Mobile - The Angels', '', '- **ID:** primum-mobile', '- **Parent:** paradiso', '- **Kind:** Sphere',
    '- **Music:** a soft, constant choral drone', '',
    '#### Description', '', 'A broken golden orrery.', '', '| Canto | What |', '| --- | --- |', '| 28 | The Point |', '',
    '#### Properties', '', '- Cantos: 28-29', '- Palette: crystal `#B9D3EF`, void `#07060D`', '',
    '## Entities', '',
    '### Angel Guard', '', '- **ID:** angel-guard', '',
    '#### Description', '', 'A melee enemy with a frontal shield.', '',
    '#### Mechanics', '', '- Comes in packs of two or three', '- HP: 40', '',
    '### The Warden', '', '- **ID:** warden', '',
    '#### Mechanics', '', '**Phases:**', '', '| Phase | Ring |', '| --- | --- |', '| 1 | 11 m |', '', '- Exposed for: 6 s', '',
  ].join('\n');

  it("reads it, keeping every line that does not fit under Import notes", () => {
    const read = readImportAnswer(answer, 'Levels.md');
    const design = read.design;
    assert.equal(design.name, '');
    assert.equal(design.engine, 'Godot');
    assert.deepEqual(design.levels.map(l => [l.id, l.parentId]), [['paradiso', undefined], ['primum-mobile', 'paradiso']]);
    assert.equal(design.levels[0].properties?.Reference, 'https://100daysofdante.com/the-9-levels-of-paradise/');
    assert.match(design.levels[1].description ?? '', /\| 28 \| The Point \|/, 'a table in a description is kept as text');
    assert.deepEqual(design.entities.find(e => e.id === 'angel-guard')!.mechanics, { HP: 40 });
    assert.deepEqual(design.entities.find(e => e.id === 'warden')!.mechanics, { 'Exposed for': '6 s' });
    const notes = design.extraSections!.find(s => s.includes(IMPORT_NOTES_HEADING))!;
    for (const kept of ['Comes in packs of two or three', 'Phases:', '| 1 | 11 m |']) {
      assert.ok(notes.includes(kept), `"${kept}" is kept in the notes`);
    }
    assert.equal(read.movedLines, 5);
    assert.ok(notes.includes('**From Entities / Angel Guard / Mechanics:**'), 'each group says where its lines came from');
    assert.ok(notes.includes('**From Entities / The Warden / Mechanics:**'));
  });

  it("adds a title when the answer has none", () => {
    const read = readImportAnswer('## Engine\n\nGodot\n', 'x.md');
    assert.equal(read.design.engine, 'Godot');
    assert.equal(read.design.name, '');
  });
});
