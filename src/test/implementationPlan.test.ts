// Tests for the implementation plan (src/plan/implementationPlan.ts).

import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import { proposePlan, readPlan, nextTask, taskPrompt, planFileName } from "../plan/implementationPlan";
import { createPreset, presetNames } from "../model/presets";
import { createEmptyDesign } from "../model/designDocument";

describe("implementation plan", () => {
  it("is named after the design document", () => {
    assert.equal(planFileName("ashen.gdd.md"), "ashen.plan.md");
  });

  it("gives every preset a plan whose tasks only depend on tasks before them", () => {
    for (const name of presetNames()) {
      const doc = createPreset(name);
      const entries = readPlan(proposePlan(doc, "game.gdd.md", "2026-12-12"));
      const seen = new Set<string>();
      for (const entry of entries) {
        assert.ok(!seen.has(entry.id), `${name}: ${entry.id} appears once`);
        for (const d of entry.dependsOn) { assert.ok(seen.has(d), `${name}: ${entry.id} depends on ${d}, which comes before it`); }
        seen.add(entry.id);
      }
      // Every entity, level and UI element has its own task.
      for (const e of doc.entities) { assert.ok(seen.has(`entity-${e.id}`), `${name}: entity ${e.id}`); }
      for (const l of doc.levels) { assert.ok(seen.has(`level-${l.id}`), `${name}: level ${l.id}`); }
      for (const u of doc.ui) { assert.ok(seen.has(`ui-${u.id}`), `${name}: UI ${u.id}`); }
      assert.equal(nextTask(entries)?.id, "setup-project");
    }
  });

  it("works for an empty design document", () => {
    const entries = readPlan(proposePlan(createEmptyDesign(), "game.gdd.md", "2026-12-12"));
    assert.deepEqual(entries.map(e => e.id), ["setup-project", "setup-tests", "data-files", "asset-loader", "camera-and-controls", "core-loop", "ui-framework", "real-assets", "playthrough", "release-build"]);
  });

  it("keeps status, notes, filled-in facts, added tasks and questions when proposed again", () => {
    const doc = createPreset("Action RPG");
    let plan = proposePlan(doc, "game.gdd.md", "2026-12-12");
    plan = plan
      .replace("- **ID:** setup-project\n- **Status:** to do", "- **ID:** setup-project\n- **Status:** done\n- **Notes:** Made with Godot 4.3.")
      .replace("- **ID:** setup-tests\n- **Status:** to do", "- **ID:** setup-tests\n- **Status:** blocked")
      .replace(/- \*\*Test command:\*\* .*/, "- **Test command:** ./test.sh")
      .replace(/## Questions\n\n.*/, "## Questions\n\n- Fixed camera? Chose: yes.")
      .replace("## Questions", "## Added tasks\n\n### Fix the wolf\n\n- **ID:** bug-wolf\n- **Status:** to do\n\n## Questions");
    doc.entities.push({ id: "bat", name: "Bat", parentId: "monster", description: "", visualHints: [], animations: [], soundEffects: [], mechanics: {} });

    const again = proposePlan(doc, "game.gdd.md", "2026-12-13", plan);
    const entries = readPlan(again);
    const byId = new Map(entries.map(e => [e.id, e]));
    assert.equal(byId.get("setup-project")?.status, "done");
    assert.match(byId.get("setup-project")!.block, /Made with Godot 4\.3/);
    assert.equal(byId.get("setup-tests")?.status, "blocked");
    assert.match(again, /- \*\*Test command:\*\* \.\/test\.sh/);
    assert.match(again, /Fixed camera\? Chose: yes\./);
    assert.ok(byId.has("bug-wolf"));
    assert.deepEqual(byId.get("entity-bat")?.dependsOn, ["entity-monster"]);
    // setup-tests is blocked, so nothing that needs it can start; the added bug task can.
    assert.equal(nextTask(entries)?.id, "bug-wolf");
  });

  it("writes a task prompt with the guidelines, the task and the design document parts it needs", () => {
    const doc = createPreset("Action RPG");
    const plan = proposePlan(doc, "game.gdd.md", "2026-12-12");
    const entry = readPlan(plan).find(e => e.id === "entity-skeleton")!;
    const prompt = taskPrompt(plan, entry, doc, "game.plan.md", "game.gdd.md");
    assert.match(prompt, /Test first/);
    assert.match(prompt, /- \*\*ID:\*\* entity-skeleton/);
    assert.match(prompt, /### Monster[\s\S]*### Skeleton warrior/, "the parent entity is included, since the skeleton inherits from it");
    assert.doesNotMatch(prompt, /Concept art/);
  });
});

describe("implementation plan with grouping entities", () => {
  it("builds an entity of type None as a shared base, not as something placed in the game", () => {
    const doc = createEmptyDesign();
    doc.entities = [
      { id: "enemies", name: "Enemies", visualType: "None", description: "", visualHints: [], animations: [], soundEffects: [], mechanics: { HP: 10 } },
      { id: "bat", name: "Bat", parentId: "enemies", visualType: "3D", description: "", visualHints: [], animations: [], soundEffects: [], mechanics: {} },
    ];
    const plan = proposePlan(doc, "game.gdd.md", "2026-12-13");
    const [group, bat] = ["entity-enemies", "entity-bat"].map(id => readPlan(plan).find(e => e.id === id)!.block);
    assert.match(group, /grouping entry/);
    assert.doesNotMatch(group, /test room/);
    assert.match(bat, /a 3D entity/);
    assert.match(bat, /test room/);
  });
});
