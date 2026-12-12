// This file contains automated tests for the design document model of the Brikstep extension.
// Tests are run with `npm test` using Node's built-in test runner.
// `describe` is used to group related tests, and `it` is used to define individual test cases.
// `assert` is used to make assertions about the behavior of the code under test.

import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import { DesignDocument, createEmptyDesign, addEntity, reParentEntity, entityChain, Entity, addLevel, addArea, setMusic, removeLevelNode, renameLevelNode, effectiveMusic, updateEntity, removeEntity, childEntities, effectiveMechanics, VISUAL_TYPES } from "../model/designDocument";
import { createPreset, presetNames } from "../model/presets";
import { MULTIPLAYER_MODELS } from "../model/fields";

describe("Design Document Model Tests", () => {
  // Protects the behavior of creating an empty design document with default values.
  it("should create an empty design document", () => {
    const doc = createEmptyDesign();
    assert.equal(doc.name, "");
    assert.equal(doc.pitch, "");
    assert.equal(doc.coreLoop, "");
    assert.deepEqual(doc.designPillars, []);
    assert.equal(doc.genre, "");
    assert.equal(doc.audience, "");
    assert.equal(doc.tone, "");
    assert.equal(doc.perspective, "");
    assert.equal(doc.controls, "");
    assert.equal(doc.engine, "");
    assert.equal(doc.multiplayerModel, "");
    assert.deepEqual(doc.levels, []);
    assert.deepEqual(doc.entities, []); // Assert that entities is an empty array
    assert.deepEqual(doc.globalSystems, []);
    assert.equal(doc.progressionAndEconomy, "");
    assert.equal(doc.winLoseAndSaveRules, "");
    assert.equal(doc.storyAndWorldSetting, "");
    assert.equal(doc.scopeAndMilestones, "");
  });

  // Protects the behavior of creating a preset design document with predefined values.
  it("should create a preset design document", () => {
    const presetName = "Platformer";
    const doc = createPreset(presetName);
    assert.match(doc.perspective, /side-on/i);
    assert.equal(doc.multiplayerModel, "Singleplayer");
    assert.ok(doc.levels.length > 0, "There should be at least one level");
    const withLives = doc.entities.find(e => e.mechanics.HP !== undefined && e.mechanics.lives !== undefined);
    assert.ok(withLives, "Platformer preset should contain an entity with HP and lives");
  });

  // Protects the rules every preset must follow, so applying one always gives a valid, useful document.
  it("every preset except Blank is filled in and valid", () => {
    for (const name of presetNames().filter(n => n !== "Blank")) {
      const doc = createPreset(name);
      const where = `preset "${name}"`;
      assert.equal(doc.name, "", `${where}: the name is left to the user`);
      assert.ok(doc.coreLoop.trim() !== "", `${where}: core loop`);
      assert.ok(doc.designPillars.length >= 2, `${where}: design pillars`);
      for (const field of ["genre", "audience", "tone", "perspective", "controls", "progressionAndEconomy", "winLoseAndSaveRules", "storyAndWorldSetting", "scopeAndMilestones"] as const) {
        assert.ok(doc[field].trim() !== "", `${where}: ${field}`);
      }
      assert.ok(MULTIPLAYER_MODELS.includes(doc.multiplayerModel), `${where}: unknown multiplayer model "${doc.multiplayerModel}"`);
      assert.ok(doc.ui.menus.length > 0 && doc.ui.hud.length > 0, `${where}: menus and HUD`);
      assert.ok(doc.levels.length > 0 && doc.levels.every(l => l.areas.length > 0), `${where}: levels with areas`);
      assert.ok(doc.entities.length >= 3, `${where}: at least three entities`);
      const seen = new Set<string>();
      for (const e of doc.entities) {
        assert.ok(!seen.has(e.id), `${where}: duplicate id ${e.id}`);
        assert.ok(e.parentId === undefined || seen.has(e.parentId), `${where}: ${e.id} has a parent that is not listed before it`);
        seen.add(e.id);
        assert.ok(e.visualType && (VISUAL_TYPES as readonly string[]).includes(e.visualType), `${where}: ${e.id} has visual type "${e.visualType}"`);
        assert.ok(e.description.trim() !== "", `${where}: ${e.id} has no description`);
      }
    }
  });

  // Protects the behavior of creating all available presets without throwing errors.
  it("should create all presets without throwing", () => {
    for (const name of presetNames()) {
      assert.doesNotThrow(() => createPreset(name), `Creating preset "${name}" should not throw`);
    }
    const blankPreset = createPreset("Blank");
    const emptyDesign = createEmptyDesign();
    assert.deepEqual(blankPreset, emptyDesign, "Blank preset should deep-equal an empty design");
  });

  // Protects the behavior of adding an entity to the design document.
  it("should add an entity to the design document", () => {
    const doc = createEmptyDesign();
    const entity: Entity = {
      id: "entity1",
      name: "Entity 1",
      description: "Description of Entity 1",
      visualHints: [],
      animations: [],
      soundEffects: [],
      mechanics: {}
    };
    addEntity(doc, entity);
    assert.deepEqual(doc.entities, [entity]);
  });

  // Protects the behavior of re-parenting an entity without creating a cycle.
  it("should re-parent an entity without creating a cycle", () => {
    const doc = createEmptyDesign();
    const entity1: Entity = { id: "entity1", name: "Entity 1", description: "Entity 1", visualHints: [], animations: [], soundEffects: [], mechanics: {} };
    const entity2: Entity = { id: "entity2", name: "Entity 2", description: "Entity 2", visualHints: [], animations: [], soundEffects: [], mechanics: {} };
    addEntity(doc, entity1);
    addEntity(doc, entity2);
    reParentEntity(doc, "entity2", "entity1");
    assert.equal(entity2.parentId, "entity1");
  });

  // Protects the behavior of throwing an error when re-parenting would create a cycle.
  it("should throw an error when re-parenting would create a cycle", () => {
    const doc = createEmptyDesign();
    const entity1: Entity = { id: "entity1", name: "Entity 1", description: "Entity 1", visualHints: [], animations: [], soundEffects: [], mechanics: {} };
    const entity2: Entity = { id: "entity2", name: "Entity 2", description: "Entity 2", visualHints: [], animations: [], soundEffects: [], mechanics: {} };
    addEntity(doc, entity1);
    addEntity(doc, entity2);
    reParentEntity(doc, "entity1", "entity2");
    assert.throws(() => reParentEntity(doc, "entity2", "entity1"), /Re-parenting would create a cycle/);
  });

  // Protects the behavior of throwing an error when re-parenting to an unknown parent.
  it("should throw an error when re-parenting to an unknown parent", () => {
    const doc = createEmptyDesign();
    const entity1: Entity = { id: "entity1", name: "Entity 1", description: "Entity 1", visualHints: [], animations: [], soundEffects: [], mechanics: {} };
    addEntity(doc, entity1);
    assert.throws(() => reParentEntity(doc, "entity1", "unknown"), /New parent entity with id unknown not found/);
  });

  // Protects the behavior of returning the entity chain in order.
  it("should return the entity chain in order", () => {
    const doc = createEmptyDesign();
    const entity1: Entity = { id: "entity1", name: "Entity 1", description: "Entity 1", visualHints: [], animations: [], soundEffects: [], mechanics: {} };
    const entity2: Entity = { id: "entity2", name: "Entity 2", description: "Entity 2", visualHints: [], animations: [], soundEffects: [], mechanics: {} };
    addEntity(doc, entity1);
    addEntity(doc, entity2);
    reParentEntity(doc, "entity2", "entity1");
    const chain = entityChain(doc, "entity2");
    assert.deepEqual(chain, [entity1, entity2], "The chain should start with the root and end with the requested entity");
  });

  // Protects the behavior of throwing an error when getting the entity chain for an unknown entity.
  it("should throw an error when getting the entity chain for an unknown entity", () => {
    const doc = createEmptyDesign();
    assert.throws(() => entityChain(doc, "unknown"), /Entity with id unknown not found/);
  });

  // After reParentEntity(doc, 'child', 'parent'), calling reParentEntity(doc, 'child', undefined) leaves child without a parentId property and childEntities(doc) includes it.
  it("should remove parentId from child when re-parenting to undefined", () => {
    const doc = createEmptyDesign();
    const parent: Entity = { id: "parent", name: "Parent", description: "", visualHints: [], animations: [], soundEffects: [], mechanics: {} };
    const child: Entity = { id: "child", name: "Child", description: "", visualHints: [], animations: [], soundEffects: [], mechanics: {}, parentId: "parent" };
    addEntity(doc, parent);
    addEntity(doc, child);
    reParentEntity(doc, "child", "parent");
    reParentEntity(doc, "child", undefined);
    assert.equal(child.parentId, undefined);
    // Both 'parent' and 'child' are top-level entities at this point.
    assert.ok(childEntities(doc).includes(child), 'child should now be a top-level entity');
    assert.ok(childEntities(doc).includes(parent), 'parent should still be a top-level entity');
  });
});

describe("Level and entity tree helpers", () => {
  it("renameLevelNode renames a level and a nested area, and throws for a path that does not exist", () => {
    const doc = createEmptyDesign();
    addLevel(doc, "Forest");
    addArea(doc, [0], "Clearing");
    renameLevelNode(doc, [0], "Dark forest");
    renameLevelNode(doc, [0, 0], "Glade");
    assert.equal(doc.levels[0].name, "Dark forest");
    assert.equal(doc.levels[0].areas[0].name, "Glade");
    assert.throws(() => renameLevelNode(doc, [0, 5], "Nowhere"));
  });

  // Protects the behavior of addLevel then addArea([0], 'Cave') then addArea([0, 0], 'Deep cave') builds the nested tree.
  it("should build a nested tree with addLevel and addArea", () => {
    const doc = createEmptyDesign();
    const level = addLevel(doc, "Level 1");
    const cave = addArea(doc, [0], "Cave");
    const deepCave = addArea(doc, [0, 0], "Deep cave");
    assert.equal(level.areas[0], cave);
    assert.equal(cave.subareas[0], deepCave);
  });

  // Protects the behavior of addArea([5], 'x') throws /Unknown path/.
  it("should throw an error when adding an area to an unknown path", () => {
    const doc = createEmptyDesign();
    assert.throws(() => addArea(doc, [5], "x"), /Unknown path/);
  });

  // Protects the behavior of effectiveMusic: level music 'theme', area without music returns 'theme'; after setMusic([0, 0], 'cave') the area returns 'cave' and the subarea [0, 0, 0] returns 'cave'.
  it("should handle effective music with level and area music", () => {
    const doc = createEmptyDesign();
    const level = addLevel(doc, "Level 1");
    level.music = "theme";
    const area = addArea(doc, [0], "Area 1");
    assert.equal(effectiveMusic(doc, [0]), "theme");
    assert.equal(effectiveMusic(doc, [0, 0]), "theme");
    setMusic(doc, [0, 0], "cave");
    assert.equal(effectiveMusic(doc, [0, 0]), "cave");
    const subarea = addArea(doc, [0, 0], "Subarea 1");
    assert.equal(effectiveMusic(doc, [0, 0, 0]), "cave");
  });

  // Protects the behavior of setMusic with '' clears the music (property removed).
  it("should clear music with setMusic('', '')", () => {
    const doc = createEmptyDesign();
    const level = addLevel(doc, "Level 1");
    level.music = "theme";
    setMusic(doc, [0], "");
    assert.equal(level.music, undefined);
  });

  // Protects the behavior of removeLevelNode([0, 0]) removes the area.
  it("should remove an area with removeLevelNode", () => {
    const doc = createEmptyDesign();
    const level = addLevel(doc, "Level 1");
    const area = addArea(doc, [0], "Area 1");
    removeLevelNode(doc, [0, 0]);
    assert.equal(level.areas.length, 0);
  });

  // Protects the behavior of updateEntity changes the description; unknown id throws.
  it("should update an entity's description and throw on unknown id", () => {
    const doc = createEmptyDesign();
    const entity: Entity = { id: "entity1", name: "Entity 1", description: "Description of Entity 1", visualHints: [], animations: [], soundEffects: [], mechanics: {} };
    addEntity(doc, entity);
    updateEntity(doc, "entity1", { description: "Updated description" });
    assert.equal(entity.description, "Updated description");
    assert.throws(() => updateEntity(doc, "unknown", { description: "Another description" }), /Entity with id unknown not found/);
  });

  // Protects the behavior of removeEntity on a middle entity moves its child to the removed entity's parent.
  it("should move child entities when removing a middle entity", () => {
    const doc = createEmptyDesign();
    const parent: Entity = { id: "parent", name: "Parent", description: "", visualHints: [], animations: [], soundEffects: [], mechanics: {} };
    const child: Entity = { id: "child", name: "Child", description: "", visualHints: [], animations: [], soundEffects: [], mechanics: {}, parentId: "parent" };
    addEntity(doc, parent);
    addEntity(doc, child);
    removeEntity(doc, "parent");
    assert.equal(child.parentId, undefined);
  });

  // Protects the behavior of childEntities(doc) returns only top-level entities.
  it("should return only top-level entities with childEntities", () => {
    const doc = createEmptyDesign();
    const parent: Entity = { id: "parent", name: "Parent", description: "", visualHints: [], animations: [], soundEffects: [], mechanics: {} };
    const child: Entity = { id: "child", name: "Child", description: "", visualHints: [], animations: [], soundEffects: [], mechanics: {}, parentId: "parent" };
    addEntity(doc, parent);
    addEntity(doc, child);
    assert.deepEqual(childEntities(doc), [parent]);
  });

  // Protects the behavior of effectiveMechanics: parent { HP: 100, speed: 5 }, child { HP: 50 } gives { HP: 50, speed: 5 }.
  it("should calculate effective mechanics with parent and child", () => {
    const doc = createEmptyDesign();
    const parent: Entity = { id: "parent", name: "Parent", description: "", visualHints: [], animations: [], soundEffects: [], mechanics: { HP: 100, speed: 5 } };
    const child: Entity = { id: "child", name: "Child", description: "", visualHints: [], animations: [], soundEffects: [], mechanics: { HP: 50 }, parentId: "parent" };
    addEntity(doc, parent);
    addEntity(doc, child);
    const mechanics = effectiveMechanics(doc, "child");
    assert.deepEqual(mechanics, { HP: 50, speed: 5 });
  });
});
