// This file contains tests for the exportMarkdown function, which converts a DesignDocument
// into a Markdown string. The tests ensure that the generated Markdown includes all the
// expected section headings and that they appear in the correct order.

import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import { exportMarkdown } from "../export";
import { createEmptyDesign, Entity } from "../model/designDocument";
import { createPreset } from "../model/presets";
import { addEntity, reParentEntity } from "../model/designDocument";

describe("exportMarkdown", () => {
  it("should contain every section heading from the README's Game design section", () => {
    const doc = createEmptyDesign();
    const markdown = exportMarkdown(doc);

    const expectedHeadings = [
      "# Untitled game",
      "## Pitch and core loop",
      "## Design pillars",
      "## Genre, audience and tone",
      "## Perspective and camera",
      "## Controls and input",
      "## Engine",
      "## Multiplayer model",
      "## Levels",
      "## Entities",
      "## Global systems",
      "## Progression and economy",
      "## Win, lose and save rules",
      "## Story and world setting",
      "## Scope and milestones"
    ];

    expectedHeadings.forEach(heading => {
      assert.ok(markdown.includes(heading), `Markdown does not contain the heading: ${heading}`);
    });
  });

  it("should have headings in the correct order", () => {
    const doc = createEmptyDesign();
    const markdown = exportMarkdown(doc);

    const expectedHeadings = [
      "# Untitled game",
      "## Pitch and core loop",
      "## Design pillars",
      "## Genre, audience and tone",
      "## Perspective and camera",
      "## Controls and input",
      "## Engine",
      "## Multiplayer model",
      "## Levels",
      "## Entities",
      "## Global systems",
      "## Progression and economy",
      "## Win, lose and save rules",
      "## Story and world setting",
      "## Scope and milestones"
    ];

    let previousIndex = -1;
    expectedHeadings.forEach(heading => {
      const currentIndex = markdown.indexOf(heading);
      assert.ok(currentIndex > previousIndex, `Heading ${heading} is not in the correct order`);
      previousIndex = currentIndex;
    });
  });

  it("should include the first level name and player entity name from a Platformer preset", () => {
    const doc = createPreset("Platformer");
    const markdown = exportMarkdown(doc);

    assert.ok(markdown.includes("Level 1"), "Markdown does not contain the first level name");
    assert.ok(markdown.includes("Player"), "Markdown does not contain the player entity name");
  });

  it("should indent child entities under their parent entities", () => {
    const doc = createEmptyDesign();
    const player: Entity = {
      id: "player",
      name: "Player",
      description: "",
      visualHints: [],
      animations: [],
      soundEffects: [],
      mechanics: {},
      parentId: undefined
    };
    const slime: Entity = {
      id: "slime",
      name: "Slime",
      description: "",
      visualHints: [],
      animations: [],
      soundEffects: [],
      mechanics: {},
      parentId: "player"
    };

    addEntity(doc, player);
    addEntity(doc, slime);
    reParentEntity(doc, slime.id, player.id);

    const markdown = exportMarkdown(doc);

    const playerLine = markdown.split('\n').findIndex(line => line.includes("**Player**"));
    const slimeLine = markdown.split('\n').findIndex(line => line.includes("**Slime**"));

    assert.ok(playerLine !== -1, "Markdown does not contain the player entity");
    assert.ok(slimeLine !== -1, "Markdown does not contain the slime entity");
    assert.ok(slimeLine > playerLine, "Slime entity does not appear after Player entity");

    const playerIndent = markdown.split('\n')[playerLine].length - markdown.split('\n')[playerLine].trimStart().length;
    const slimeIndent = markdown.split('\n')[slimeLine].length - markdown.split('\n')[slimeLine].trimStart().length;

    assert.ok(slimeIndent > playerIndent, "Slime entity is not indented more than Player entity");
    assert.ok(markdown.startsWith("# "), "Markdown does not start with a top-level heading");
  });
});
