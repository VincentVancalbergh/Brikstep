// Tests for linked files: the Files lists of UI elements, levels and entities (src/linkedFiles.ts,
// the Files sections in src/gdd/markdown.ts and the file types in src/model/designDocument.ts).

import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, mkdirSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { createEmptyDesign, changeId, fileTypesFor, FILE_TYPES, LinkedFile } from "../model/designDocument";
import { parseGdd, serializeGdd } from "../gdd/markdown";
import { storedPath, fullPath, nameOfFile, missingFiles } from "../linkedFiles";
import { stepOptions, chooseOption, unchooseOption, notReadyReason } from "../pipeline/conceptArt";

const FILES: LinkedFile[] = [
  { name: "Front view", type: "Concept", path: "assets/slime/front.png" },
  { name: "Old [v2] model", type: "", path: "../art/old slime (final).blend" },
  { name: "", type: "Texture", path: "" },
];

function sample() {
  const doc = createEmptyDesign();
  doc.ui = [{ id: "hud", name: "HUD", files: [FILES[0]] }];
  doc.levels = [{ id: "cave", name: "Cave", files: [FILES[2]] }];
  doc.entities = [{ id: "slime", name: "Slime", description: "", visualHints: [], animations: [], soundEffects: [], mechanics: {}, files: FILES.map(f => ({ ...f })) }];
  return doc;
}

describe("linked files in the design document", () => {
  it("are written as Markdown links and read back the same", () => {
    const doc = sample();
    const text = serializeGdd(doc);
    assert.match(text, /#### Files\n\n- \[Front view\]\(assets\/slime\/front\.png\) \(Concept\)\n/);
    assert.match(text, /- \[Old \\\[v2\\\] model\]\(<\.\.\/art\/old slime \(final\)\.blend>\)\n/, "odd characters are escaped, no type is left out");
    assert.match(text, /- \[\]\(\) \(Texture\)/, "an entry without a file yet is kept");
    const back = parseGdd(text);
    assert.deepEqual(back.entities[0].files, doc.entities[0].files);
    assert.deepEqual(back.ui[0].files, doc.ui[0].files);
    assert.deepEqual(back.levels[0].files, doc.levels[0].files);
  });

  it("reports a line that is not a file", () => {
    const text = serializeGdd(sample()).replace("- [Front view](assets/slime/front.png) (Concept)", "- front.png");
    assert.throws(() => parseGdd(text), /Expected a file as "\[name\]\(path\) \(type\)"/);
  });

  it("follow an entity's new ID when they are in its assets folder", () => {
    const doc = sample();
    changeId(doc, "entities", "slime", "green-slime");
    assert.equal(doc.entities[0].files![0].path, "assets/green-slime/front.png");
    assert.equal(doc.entities[0].files![1].path, "../art/old slime (final).blend", "files elsewhere stay");
  });
});

describe("file types", () => {
  it("suggests the types each kind of item needs", () => {
    assert.deepEqual(fileTypesFor("ui"), [...FILE_TYPES.all, ...FILE_TYPES.ui]);
    assert.deepEqual(fileTypesFor("levels"), [...FILE_TYPES.all, ...FILE_TYPES.level]);
    assert.deepEqual(fileTypesFor("entities", "3D"), [...FILE_TYPES.all, ...FILE_TYPES.entity3d]);
    assert.deepEqual(fileTypesFor("entities", "Cloth"), [...FILE_TYPES.all, ...FILE_TYPES.entity3d, ...FILE_TYPES.cloth]);
    assert.deepEqual(fileTypesFor("entities", "Composite 3D"), [...FILE_TYPES.all, ...FILE_TYPES.entity3d]);
    assert.deepEqual(fileTypesFor("entities", "2D sprite (image to video)"), [...FILE_TYPES.all, ...FILE_TYPES.entity2d]);
    assert.deepEqual(fileTypesFor("entities"), [...FILE_TYPES.all, ...FILE_TYPES.entity3d, ...FILE_TYPES.entity2d], "type not chosen yet: both");
  });
});

describe("linked file paths", () => {
  const gdd = join(tmpdir(), "game", "docs", "game.gdd.md");

  it("are stored relative to the design document, with forward slashes", () => {
    assert.equal(storedPath(gdd, join(tmpdir(), "game", "docs", "assets", "a.png")), "assets/a.png");
    assert.equal(storedPath(gdd, join(tmpdir(), "game", "art", "b.png")), "../art/b.png");
    assert.equal(fullPath(gdd, "../art/b.png"), join(tmpdir(), "game", "art", "b.png"));
    assert.equal(nameOfFile("C:/x/Front view.png"), "Front view");
  });

  it("are reported when the file does not exist", async () => {
    const folder = mkdtempSync(join(tmpdir(), "brikstep-files-"));
    mkdirSync(join(folder, "assets", "slime"), { recursive: true });
    writeFileSync(join(folder, "assets", "slime", "front.png"), "");
    const missing = await missingFiles(join(folder, "game.gdd.md"), sample());
    assert.deepEqual(missing, ["../art/old slime (final).blend"]);
  });
});

describe("linked files in the concept art pipeline", () => {
  function bat() {
    return {
      id: "bat", name: "Bat", description: "", visualHints: [], animations: [], soundEffects: [], mechanics: {}, visualType: "3D" as const,
      conceptArt: { prompts: [{ value: "a bat", chosen: true }], conceptImages: [{ value: "assets/bat/concept-1.png", chosen: true }], tPoses: [] },
      files: [
        { name: "Old concept", type: "concept", path: "../art/bat.png" },
        { name: "Cut out", type: "Cropped Concept", path: "../art/bat-cut.png" },
        { name: "Prompt", type: "Prompt", path: "prompt.txt" },
        { name: "Pose", type: "T-Pose", path: "" },
      ],
    };
  }

  it("offers linked files after the results, without repeating one", () => {
    const entity = bat();
    const options = stepOptions(entity, "conceptImages");
    assert.deepEqual(options.map(o => [o.value, o.chosen, o.linked?.name ?? ""]),
      [["assets/bat/concept-1.png", true, ""], ["../art/bat.png", false, "Old concept"], ["../art/bat-cut.png", false, "Cut out"]]);
    assert.deepEqual(stepOptions(entity, "tPoses"), [], "a linked file without a location is not offered");
    assert.deepEqual(stepOptions(entity, "prompts", new Map([["prompt.txt", "a spooky bat"]])).map(o => o.value), ["a bat", "a spooky bat"]);
  });

  it("stores a linked file once it is chosen; a Cropped Concept needs no crop", () => {
    const entity = bat();
    chooseOption(entity, "conceptImages", 2, undefined, { width: 300, height: 500 });
    assert.deepEqual(entity.conceptArt.conceptImages.map(c => [c.value, c.chosen]), [["assets/bat/concept-1.png", false], ["../art/bat-cut.png", true]]);
    assert.deepEqual((entity.conceptArt as { crop?: unknown }).crop, { x: 0, y: 0, width: 300, height: 500 });
    assert.equal(notReadyReason(entity, "tPoses"), undefined, "ready for the T-pose step");
    chooseOption(entity, "conceptImages", stepOptions(entity, "conceptImages").findIndex(o => o.value === "../art/bat.png"));
    assert.equal((entity.conceptArt as { crop?: unknown }).crop, undefined, "a plain Concept still needs cropping");
    assert.equal(stepOptions(entity, "conceptImages").length, 3, "chosen files are not offered twice");
  });
});

describe("unchooseOption", () => {
  const files = [{ name: "Old", type: "Cropped Concept", path: "../old.png" }];
  const entity = () => ({ id: "bat", name: "Bat", description: "", visualHints: [], animations: [], soundEffects: [], mechanics: {}, files,
    conceptArt: { prompts: [], conceptImages: [{ value: "a.png", chosen: false }], tPoses: [] } });

  it("takes a linked image and its crop back out, leaving it as an option", () => {
    const e = entity();
    chooseOption(e, "conceptImages", 1, undefined, { width: 100, height: 200 });
    assert.equal(e.conceptArt.conceptImages.length, 2);
    unchooseOption(e, "conceptImages", 1);
    assert.deepEqual(e.conceptArt, entity().conceptArt);
    assert.deepEqual(stepOptions(e, "conceptImages").map(o => [o.value, o.chosen]), [["a.png", false], ["../old.png", false]]);
  });

  it("keeps a generated image, and ignores an option that is not chosen", () => {
    const e = entity();
    chooseOption(e, "conceptImages", 0);
    unchooseOption(e, "conceptImages", 1);
    assert.equal(e.conceptArt.conceptImages[0].chosen, true);
    unchooseOption(e, "conceptImages", 0);
    assert.deepEqual(e.conceptArt.conceptImages, [{ value: "a.png", chosen: false }]);
  });
});
