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
