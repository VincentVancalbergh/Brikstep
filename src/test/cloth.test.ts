// Tests for the 3D to cloth workflow (src/pipeline/cloth.ts and media/blender/cloth.py).

import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { execFileSync } from "child_process";
import { blenderCandidates, clothArguments, readClothOutput } from "../pipeline/cloth";
import { fileTypesFor, FILE_TYPES } from "../model/designDocument";

describe("3D to cloth", () => {
  it("looks for the newest Blender first on Windows", () => {
    assert.deepEqual(blenderCandidates("win32", ["Blender 3.6", "Blender 4.10", "Blender 4.3"], "C:\\Program Files\\"), [
      "C:\\Program Files\\Blender Foundation\\Blender 4.10\\blender.exe",
      "C:\\Program Files\\Blender Foundation\\Blender 4.3\\blender.exe",
      "C:\\Program Files\\Blender Foundation\\Blender 3.6\\blender.exe",
    ]);
    assert.deepEqual(blenderCandidates("darwin"), ["/Applications/Blender.app/Contents/MacOS/Blender"]);
  });

  it("passes the choices to the script after --, with the body last and only when given", () => {
    assert.deepEqual(clothArguments("cloth.py", "in.glb", "out.glb", 1999.6, "back", "top"),
      ["--background", "--factory-startup", "--python", "cloth.py", "--", "in.glb", "out.glb", "2000", "back", "top"]);
    assert.equal(clothArguments("cloth.py", "in.glb", "out.glb", 2000, "outside", "body", "body.glb").pop(), "body.glb");
  });

  it("reads the result, the script's own error, or a Python error", () => {
    assert.deepEqual(readClothOutput('Blender 4.3\nBRIKSTEP_RESULT {"faces": 10, "vertices": 12, "pinned": 3, "blend": "x.blend"}\nBlender quit'),
      { faces: 10, vertices: 12, pinned: 3, blend: "x.blend" });
    assert.deepEqual(readClothOutput("BRIKSTEP_ERROR No faces were left."), { error: "No faces were left." });
    assert.match((readClothOutput('Traceback (most recent call last):\n  File "x"\nValueError: bad\n') as { error: string }).error, /ValueError: bad/);
    assert.match((readClothOutput("Blender quit") as { error: string }).error, /without a result/);
  });

  it("suggests Cloth Mesh as a file type for Cloth entities only", () => {
    assert.ok(fileTypesFor("entities", "Cloth").includes(FILE_TYPES.cloth[0]));
    assert.ok(!fileTypesFor("entities", "3D").includes(FILE_TYPES.cloth[0]));
  });

  // Runs the real script when Blender is installed in a usual place: a thick, closed cape goes in,
  // a single layer with its top edge pinned comes out.
  const blender = findBlender();
  it("turns a thick model into a single layer with Blender", { skip: blender ? false : "Blender is not installed", timeout: 180000 }, () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), "brikstep-cloth-"));
    try {
      const make = path.join(folder, "make.py");
      fs.writeFileSync(make, [
        "import bpy, sys",
        "out = sys.argv[sys.argv.index('--') + 1]",
        "bpy.ops.wm.read_factory_settings(use_empty=True)",
        "bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 0.3, 1.0))",
        "c = bpy.context.object",
        "c.rotation_euler = (1.5708, 0, 0)",
        "bpy.ops.object.transform_apply(rotation=True)",
        "bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.subdivide(number_cuts=10); bpy.ops.object.mode_set(mode='OBJECT')",
        "m = c.modifiers.new('t', 'SOLIDIFY'); m.thickness = 0.02; bpy.ops.object.modifier_apply(modifier='t')",
        "bpy.ops.export_scene.gltf(filepath=out, export_format='GLB')",
      ].join("\n"));
      const input = path.join(folder, "cape.glb");
      execFileSync(blender!, ["--background", "--factory-startup", "--python", make, "--", input], { stdio: "pipe" });
      const output = path.join(folder, "cloth.glb");
      const script = path.join(__dirname, "..", "..", "media", "blender", "cloth.py");
      const text = execFileSync(blender!, clothArguments(script, input, output, 800, "back", "top"), { encoding: "utf8", stdio: "pipe" });
      const result = readClothOutput(text);
      assert.ok(!("error" in result), "error" in result ? result.error : "");
      if ("error" in result) { return; }
      assert.ok(fs.existsSync(output) && fs.existsSync(result.blend));
      // The closed model had about twice the faces of one side; one side of 800 faces is left.
      assert.ok(result.faces > 400 && result.faces < 1600, `faces: ${result.faces}`);
      assert.ok(result.pinned > 0 && result.pinned < result.vertices / 4, `pinned: ${result.pinned} of ${result.vertices}`);
    } finally {
      fs.rmSync(folder, { recursive: true, force: true });
    }
  });
});

function findBlender(): string | undefined {
  const programFiles = process.env["ProgramFiles"] ?? "C:\\Program Files";
  let versions: string[] = [];
  try { versions = fs.readdirSync(path.join(programFiles, "Blender Foundation")); } catch { /* not there */ }
  return blenderCandidates(process.platform, versions, programFiles).find(p => fs.existsSync(p));
}
