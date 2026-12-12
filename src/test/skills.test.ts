// Tests for the AI skills (src/skills/skillTexts.ts) and their checker script (src/tools/checkGdd.ts).

import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import { skillFiles, SKILL_NAMES } from "../skills/skillTexts";
import { checkFile } from "../tools/checkGdd";
import { parseGdd, serializeGdd } from "../gdd/markdown";
import { GDD_SECTIONS } from "../model/fields";
import { createPreset } from "../model/presets";
import { createProposal, writeProposal } from "../gdd/mergeProposal";
import { createEmptyDesign } from "../model/designDocument";

describe("AI skills", () => {
  const files = skillFiles();

  it("writes one SKILL.md per skill, each with a name and a description", () => {
    assert.deepEqual(files.map(f => f.path), SKILL_NAMES.map(n => `${n}/SKILL.md`));
    for (const [i, file] of files.entries()) {
      const head = /^---\nname: (.+)\ndescription: (.+)\n---\n/.exec(file.content);
      assert.ok(head, `${file.path} starts with a header`);
      assert.equal(head![1], SKILL_NAMES[i]);
      assert.ok(head![2].length > 50 && head![2].length < 1024, 'the description says when to use the skill');
    }
  });

  it("shows an example document that Brikstep's parser reads, and names every section", () => {
    const skill = files[0].content;
    const example = /```markdown\n([\s\S]*?)\n```/.exec(skill)![1];
    const doc = parseGdd(example);
    assert.equal(doc.levels.length, 3);
    assert.equal(doc.entities[1].parentId, 'enemy');
    for (const section of GDD_SECTIONS) { assert.ok(skill.includes(`## ${section.heading}`), section.heading); }
  });
});

describe("check-gdd", () => {
  const disk: Record<string, string> = {};
  const read = (p: string) => { if (!(p in disk)) { throw new Error('not found'); } return disk[p]; };
  const exists = (p: string) => p in disk;

  it("says OK for a good document and names the line of a broken one", () => {
    disk['game.gdd.md'] = serializeGdd(createPreset('Platformer'));
    const good = checkFile('game.gdd.md', read, exists);
    assert.ok(good.ok);
    assert.match(good.lines[0], /^OK: game\.gdd\.md .*levels/);

    disk['bad.gdd.md'] = disk['game.gdd.md'].replace('- **ID:** hero', '- **ID:** hero\n- **Colour:** red');
    const bad = checkFile('bad.gdd.md', read, exists);
    assert.ok(!bad.ok);
    assert.match(bad.lines[0], /^bad\.gdd\.md:\d+: Unknown property "Colour"/);

    disk['typo.gdd.md'] = disk['game.gdd.md'].replace('## Engine', '## Engin') + '\n## Notes\n\nKept apart, and that is fine.\n';
    const typo = checkFile('typo.gdd.md', read, exists);
    assert.ok(!typo.ok);
    assert.deepEqual(typo.lines.length, 1, 'a real extra section like Notes is fine');
    assert.match(typo.lines[0], /^typo\.gdd\.md:\d+: "## Engin" is not a Brikstep section.*Did you mean "## Engine"\?/);
  });

  it("checks that a merge proposal can be applied to its design document", () => {
    const current = createPreset('Platformer');
    disk['game.gdd.md'] = serializeGdd(current);
    const imported = createEmptyDesign();
    imported.tone = 'Grim';
    const proposal = createProposal(current, [{ source: 'notes.md', design: imported }], 'game.gdd.md');
    proposal.sections[0].proposed = 'Grim';
    disk['game.merge.json'] = writeProposal(proposal);
    const ok = checkFile('game.merge.json', read, exists);
    assert.ok(ok.ok, ok.lines[0]);
    assert.match(ok.lines[0], /changes 1 of 1 parts/);

    const levelProposal = createProposal(current, [{ source: 'n.md', design: { ...createEmptyDesign(), levels: [{ id: 'x', name: 'New place' }] } }], 'game.gdd.md');
    levelProposal.sections[0].proposed = '### New place\n\n- **ID:** x\n- **Parent:** nowhere';
    disk['bad.merge.json'] = writeProposal(levelProposal);
    const bad = checkFile('bad.merge.json', read, exists);
    assert.ok(!bad.ok);
    assert.match(bad.lines[0], /unknown Parent "nowhere"/);
  });
});
