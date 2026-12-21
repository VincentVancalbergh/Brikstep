// Tests for events and questchains: the model, the Markdown format, merging, import and the plan.

import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import {
  DesignDocument, addEvent, addQuest, changeId, createEmptyDesign, eventsOfQuest, idFollowsName, moveInTree, removeQuest, updateEvent, updateQuest,
} from "../model/designDocument";
import { parseGdd, serializeGdd } from "../gdd/markdown";
import { addImported, applyProposal, createProposal } from "../gdd/mergeProposal";
import { readImportAnswer } from "../gdd/importPrompt";
import { planMilestones } from "../plan/implementationPlan";

/** Two questchains; in the first, one event ends the first quest and offers the second. */
function questDesign(): DesignDocument {
  const doc = createEmptyDesign();
  doc.name = "Wolves";
  doc.events = [
    { id: "wolf-events", name: "Wolf events" },
    { id: "den-found", name: "Den found", parentId: "wolf-events", trigger: "Area discovered: Wolf den" },
    { id: "king-dies", name: "Wolf king dies", parentId: "wolf-events", trigger: "Entity dies: Wolf king" },
  ];
  doc.quests = [
    { id: "wolves", name: "The wolf problem" },
    { id: "find-den", name: "Find the den", parentId: "wolves", presentedBy: "Added to an entity's dialog: Shepherd", endsOn: "den-found", objectives: ["Find the den"] },
    { id: "slay-king", name: "Slay the king", parentId: "wolves", availableOn: "den-found", presentedBy: "Popped up", endsOn: "king-dies",
      startText: "The king is here.\n\n# Beware", progressionText: "He still lives.", objectives: ["Defeat the king", "Take his pelt"], completionText: "Peace at last.",
      eventEffects: ["king-dies: play the howl", "king-dies: cutscene: sunrise"], rewards: { XP: 100, Items: "Wolf pelt", Currency: "50 gold" } },
    { id: "other", name: "Other chain" },
  ];
  return doc;
}

describe("events and questchains", () => {
  it("round-trips every field, also two effects on the same event", () => {
    const doc = questDesign();
    const text = serializeGdd(doc);
    assert.deepEqual(parseGdd(text), doc);
    assert.equal(serializeGdd(parseGdd(text)), text);
  });

  it("reads documents made before these sections existed", () => {
    const old = serializeGdd(createEmptyDesign()).replace("## Events\n\n## Questchains\n\n", "");
    assert.ok(!old.includes("Events"));
    assert.deepEqual(parseGdd(old), createEmptyDesign());
  });

  it("explains a forgotten Parent, a quest inside a quest and a misspelled heading", () => {
    const text = serializeGdd(questDesign());
    assert.throws(() => parseGdd(text.replace("- **ID:** find-den\n- **Parent:** wolves", "- **ID:** find-den")), /"Find the den" has no Parent, so it is a questchain/);
    assert.throws(() => parseGdd(text.replace("- **ID:** slay-king\n- **Parent:** wolves", "- **ID:** slay-king\n- **Parent:** find-den")), /must be a questchain/);
    assert.throws(() => parseGdd(text.replace("#### Rewards", "#### Reward")), /Unknown heading "Reward" under the quest "Slay the king"/);
    assert.throws(() => parseGdd(text.replace("## Questchains", "#### Trigger\n\n## Questchains")), /Unknown heading "Trigger" under the event/);
  });

  it("lets quests follow an event's new ID, also when a placeholder ID follows the name", () => {
    const doc = questDesign();
    changeId(doc, "events", "king-dies", "king-falls");
    assert.equal(doc.quests[2].endsOn, "king-falls");
    assert.deepEqual(doc.quests[2].eventEffects, ["king-falls: play the howl", "king-falls: cutscene: sunrise"]);
    const event = addEvent(doc, "New event");
    updateQuest(doc, "find-den", { availableOn: event.id });
    updateEvent(doc, event.id, { name: "Shepherd met" });
    idFollowsName(doc, "events", event.id);
    assert.equal(doc.quests[1].availableOn, "shepherd-met");
    assert.deepEqual(eventsOfQuest(doc, doc.quests[2]).map(e => e.id), ["den-found", "king-falls"]);
  });

  it("keeps quests directly inside questchains when moving, and removes a chain with its quests", () => {
    const doc = questDesign();
    const before = structuredClone(doc.quests);
    assert.throws(() => moveInTree(doc, "quests", "find-den", undefined, "after"), /must be inside a questchain/);
    assert.throws(() => moveInTree(doc, "quests", "find-den", "slay-king", "inside"), /inside another quest/);
    assert.throws(() => moveInTree(doc, "quests", "other", "wolves", "inside"), /inside another one/);
    assert.deepEqual(doc.quests, before, "a refused move changes nothing");
    moveInTree(doc, "quests", "slay-king", "find-den", "before");
    assert.deepEqual(doc.quests.map(q => q.id), ["wolves", "slay-king", "find-den", "other"]);
    moveInTree(doc, "quests", "find-den", "other", "inside");
    assert.equal(addQuest(doc, "Extra", "other").parentId, "other");
    assert.throws(() => updateQuest(doc, "other", { startText: "x" }), /only has a name/);
    removeQuest(doc, "wolves");
    assert.deepEqual(doc.quests.map(q => q.id), ["other", "find-den", "extra"]);
    parseGdd(serializeGdd(doc));
  });

  it("merges an import: matches by name, fills in and adds, and translates event IDs", () => {
    const current = questDesign();
    const imported = createEmptyDesign();
    imported.events = [{ id: "e1", name: "Wolf events" }, { id: "e2", name: "wolf king dies", parentId: "e1" }];
    imported.quests = [
      { id: "c", name: "The wolf problem" },
      { id: "q1", name: "Find the den", parentId: "c", startText: "Sheep are missing.", objectives: ["Ask the shepherd"] },
      { id: "q2", name: "Celebrate", parentId: "c", availableOn: "e2", eventEffects: ["e2: fireworks"] },
    ];
    const proposal = createProposal(current, [{ source: "notes.md", design: imported }], "wolves.gdd.md");
    assert.deepEqual(proposal.sections.map(s => s.key), ["quest:find-den", "quest:q2"]);

    // The Add Imported button does the same for a quest inside a questchain.
    const section = structuredClone(proposal.sections[0]);
    section.proposed = section.current;
    addImported(section, 0);
    assert.equal(section.proposed, proposal.sections[0].proposed);

    applyProposal(current, proposal);
    const den = current.quests.find(q => q.id === "find-den")!;
    assert.equal(den.startText, "Sheep are missing.");
    assert.deepEqual(den.objectives, ["Find the den", "Ask the shepherd"]);
    const party = current.quests.find(q => q.id === "q2")!;
    assert.deepEqual([party.parentId, party.availableOn, party.eventEffects], ["wolves", "king-dies", ["king-dies: fireworks"]]);
  });

  it("drops the template's examples from an import, but keeps real quests put under the example chain", () => {
    const answer = ["# Game", "## Events", "### Example event", "- **ID:** example-event", "- **Trigger:** Entity dies: Example entity",
      "## Questchains", "### Example questchain", "- **ID:** example-questchain", "### Example quest", "- **ID:** example-quest", "- **Parent:** example-questchain",
      "### Real quest", "- **ID:** real-quest", "- **Parent:** example-questchain", "#### Start text", "Go."].join("\n");
    const { design } = readImportAnswer(answer, "notes");
    assert.deepEqual(design.events, []);
    assert.deepEqual(design.quests.map(q => [q.name, q.startText]), [["Unnamed questchain", undefined], ["Real quest", "Go."]]);
  });

  it("plans the event system before the events, and the events before the quests that use them", () => {
    const tasks = planMilestones(questDesign()).flatMap(m => m.tasks);
    const ids = tasks.map(t => t.id);
    assert.ok(!ids.includes("event-wolf-events"), "a group is not an event to build");
    assert.deepEqual(tasks.find(t => t.id === "quest-slay-king")!.dependsOn, ["quests-foundation", "event-den-found", "event-king-dies"]);
    for (const [i, task] of tasks.entries()) { for (const d of task.dependsOn) { assert.ok(ids.indexOf(d) >= 0 && ids.indexOf(d) < i, `${task.id} after ${d}`); } }
    assert.ok(!planMilestones(createEmptyDesign()).flatMap(m => m.tasks).some(t => /^(events|quests)-/.test(t.id)));
  });
});
