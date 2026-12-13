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
