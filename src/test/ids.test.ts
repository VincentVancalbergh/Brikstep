// Tests for changing IDs (src/model/tree.ts and src/model/designDocument.ts).

import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import { createEmptyDesign, changeId, idFollowsName, slug, addUiElement } from "../model/designDocument";
import { cleanId, idProblem } from "../model/tree";
import { parseGdd, serializeGdd } from "../gdd/markdown";
import { readImportAnswer } from "../gdd/importPrompt";

function sample() {
  const doc = createEmptyDesign();
  doc.ui = [
    { id: "hud", name: "HUD" },
    { id: "health-bar-the-health-bar-is-located-at-the-top-left", name: "Health bar", parentId: "hud" },
    { id: "heart", name: "Heart", parentId: "health-bar-the-health-bar-is-located-at-the-top-left" },
  ];
  return doc;
}

describe("changing IDs", () => {
  it("renames an item and moves the items inside it along", () => {
    const doc = sample();
    changeId(doc, "ui", "health-bar-the-health-bar-is-located-at-the-top-left", "health-bar");
    assert.deepEqual(doc.ui.map(u => [u.id, u.parentId ?? ""]), [["hud", ""], ["health-bar", "hud"], ["heart", "health-bar"]]);
    assert.deepEqual(parseGdd(serializeGdd(doc)).ui, doc.ui, "the document is still valid");
  });

  it("refuses an ID that is taken, empty, too long or has odd characters", () => {
    const doc = sample();
    assert.throws(() => changeId(doc, "ui", "heart", "hud"), /"HUD" already has the ID hud/);
    assert.throws(() => changeId(doc, "ui", "heart", "HUD"), /lower-case/);
    assert.throws(() => changeId(doc, "ui", "heart", ""), /cannot be empty/);
    assert.throws(() => changeId(doc, "ui", "heart", "a".repeat(61)), /at most 60/);
    assert.throws(() => changeId(doc, "ui", "heart", "my heart"), /lower-case/);
    assert.equal(idProblem(doc.ui, "heart", cleanId(" My Heart ")), undefined, "typed text is cleaned first");
    assert.equal(cleanId(" My Heart "), "my-heart");
    // Each tree has its own IDs: a level may use an ID a UI element has.
    doc.levels = [{ id: "start", name: "Start" }];
    changeId(doc, "levels", "start", "hud");
    assert.equal(doc.levels[0].id, "hud");
  });

  it("gives a placeholder ID a real one when the item is named, but leaves chosen IDs alone", () => {
    const doc = createEmptyDesign();
    const part = addUiElement(doc, "New part");
    assert.equal(part.id, "new-part");
    part.name = "Mana bar";
    idFollowsName(doc, "ui", "new-part");
    assert.equal(doc.ui[0].id, "mana-bar");
    doc.ui[0].name = "Blue bar";
    idFollowsName(doc, "ui", "mana-bar");
    assert.equal(doc.ui[0].id, "mana-bar", "an ID that is not a placeholder stays");

    doc.entities = [{ id: "new-entity-3", name: "Ghoul", description: "", visualHints: [], animations: [], soundEffects: [], mechanics: {},
      conceptArt: { prompts: [], conceptImages: [], tPoses: [] } }];
    idFollowsName(doc, "entities", "new-entity-3");
    assert.equal(doc.entities[0].id, "new-entity-3", "an entity with concept art keeps its ID (its files are in assets/<id>/)");
  });

  it("makes short IDs from long names", () => {
    const id = slug("Health bar. The health bar is located at the top left of the screen and it displays the player's current health");
    assert.equal(id, "health-bar-the-health-bar-is-located-at");
    assert.ok(id.length <= 40);
    assert.equal(slug("Supercalifragilisticexpialidocious-and-a-very-long-word-indeed"), "supercalifragilisticexpialidocious-and-a");
  });

  it("shortens long IDs an import wrote", () => {
    const answer = "# Game\n\n## UI\n\n### HUD\n\n- **ID:** hud\n\n### Health bar\n\n- **ID:** health-bar-the-health-bar-is-located-at-the-top-left-of-the-screen\n- **Parent:** hud\n\n### Heart\n\n- **ID:** heart\n- **Parent:** health-bar-the-health-bar-is-located-at-the-top-left-of-the-screen\n";
    const { design } = readImportAnswer(answer, "notes.md");
    assert.deepEqual(design.ui.map(u => [u.id, u.parentId ?? ""]), [["hud", ""], ["health-bar-the-health-bar-is-located-at", "hud"], ["heart", "health-bar-the-health-bar-is-located-at"]]);
  });
});
