// Tests for renaming an entity's folder of generated files (src/assetFolders.ts), with and without
// Git, using real folders in the temp directory.

import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import { promises as fs } from "fs";
import { join } from "path";
import { tmpdir } from "os";
import { entitiesWithAssets, moveAssetFolder, git } from "../assetFolders";
import { createEmptyDesign, changeId } from "../model/designDocument";

async function project(): Promise<string> {
  const root = await fs.mkdtemp(join(tmpdir(), "brikstep-assets-"));
  await fs.mkdir(join(root, "assets", "new-entity-3"), { recursive: true });
  await fs.writeFile(join(root, "assets", "new-entity-3", "concept-1.png"), "png");
  await fs.writeFile(join(root, "game.gdd.md"), "# Game\n");
  return root;
}

describe("asset folders", () => {
  it("lists the entities that have a folder, and renames one without Git", async () => {
    const root = await project();
    const gdd = join(root, "game.gdd.md");
    assert.deepEqual(await entitiesWithAssets(gdd), ["new-entity-3"]);
    assert.equal(await moveAssetFolder(gdd, "new-entity-3", "ghoul"), "rename");
    assert.deepEqual(await entitiesWithAssets(gdd), ["ghoul"]);
    assert.equal(await fs.readFile(join(root, "assets", "ghoul", "concept-1.png"), "utf8"), "png");
    assert.equal(await moveAssetFolder(gdd, "bat", "vampire-bat"), "none", "an entity without a folder moves nothing");
    await fs.rm(root, { recursive: true, force: true });
  });

  it("refuses to move onto a folder that already exists", async () => {
    const root = await project();
    await fs.mkdir(join(root, "assets", "ghoul"));
    await assert.rejects(moveAssetFolder(join(root, "game.gdd.md"), "new-entity-3", "ghoul"), /assets\/ghoul already exists/);
    assert.deepEqual((await entitiesWithAssets(join(root, "game.gdd.md"))).sort(), ["ghoul", "new-entity-3"]);
    await fs.rm(root, { recursive: true, force: true });
  });

  it("uses git mv when Git tracks the files, and takes untracked files along", async () => {
    const root = await project();
    await git(root, ["init", "-q"]);
    await git(root, ["add", "."]);
    await git(root, ["-c", "user.name=Test", "-c", "user.email=test@example.com", "commit", "-q", "-m", "start"]);
    await fs.writeFile(join(root, "assets", "new-entity-3", "tpose-1.png"), "new");
    assert.equal(await moveAssetFolder(join(root, "game.gdd.md"), "new-entity-3", "ghoul"), "git");
    const status = await git(root, ["status", "--porcelain"]);
    assert.match(status, /^R {2}assets\/new-entity-3\/concept-1\.png -> assets\/ghoul\/concept-1\.png$/m, "Git records a rename");
    assert.match(status, /^\?\? assets\/ghoul\/tpose-1\.png$/m, "the untracked file moved too");
    await fs.rm(root, { recursive: true, force: true });
  });

  it("changes the paths in the entity's concept art with its ID", () => {
    const doc = createEmptyDesign();
    doc.entities = [{ id: "new-entity-3", name: "Ghoul", description: "", visualHints: [], animations: [], soundEffects: [], mechanics: {},
      conceptArt: { prompts: [{ value: "assets/new-entity-3/ is not a path here", chosen: true }],
        conceptImages: [{ value: "assets/new-entity-3/concept-1.png", chosen: true }, { value: "elsewhere/x.png", chosen: false }],
        tPoses: [{ value: "assets/new-entity-3/tpose-1.png", chosen: false }] },
      models: [{ value: "assets/new-entity-3/model-1.glb", chosen: true }] }];
    changeId(doc, "entities", "new-entity-3", "ghoul");
    const art = doc.entities[0].conceptArt!;
    assert.deepEqual(art.conceptImages.map(c => c.value), ["assets/ghoul/concept-1.png", "elsewhere/x.png"]);
    assert.deepEqual(art.tPoses.map(c => c.value), ["assets/ghoul/tpose-1.png"]);
    assert.deepEqual(doc.entities[0].models, [{ value: "assets/ghoul/model-1.glb", chosen: true }]);
    assert.equal(art.prompts[0].value, "assets/new-entity-3/ is not a path here", "prompts are text, not paths");
  });
});
