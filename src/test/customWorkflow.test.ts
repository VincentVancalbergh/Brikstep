// Tests for src/ai/customWorkflow.ts: reading a workflow exported from ComfyUI and filling in its inputs.

import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import {
  readApiWorkflow, findInputs, checkInputs, fillWorkflow, pickResult, filesInOutputs, ApiWorkflow,
} from "../ai/customWorkflow";
import { starterWorkflow, describeRejection } from "../ai/comfyui";
import { IMAGE_STEP_IO } from "../ai/imageOperations";
import { ComfyError } from "../errors";

/** A small texturing workflow: the model and picture are marked by node titles, the prompt by a marker. */
const texturing = (): ApiWorkflow => ({
  '1': { class_type: 'Load3DAdvanced', inputs: { model_file: '3d/old.glb', viewport_state: {}, width: 512, height: 512 }, _meta: { title: 'Brikstep mesh' } },
  '2': { class_type: 'LoadImage', inputs: { image: 'frog.png' }, _meta: { title: '  brikstep   IMAGE ' } },
  '3': { class_type: 'CLIPTextEncode', inputs: { text: 'a {{prompt}}, game asset', clip: ['9', 0] } },
  '4': { class_type: 'KSampler', inputs: { seed: 5, steps: 4, model: ['9', 0] } },
  '5': { class_type: 'KSampler', inputs: { noise_seed: 5, steps: 4 } },
  '6': { class_type: 'SaveGLB', inputs: { mesh: ['1', 0], filename_prefix: '3d/out' } },
});

describe("readApiWorkflow", () => {
  it("reads the API format, also when wrapped in { prompt }", () => {
    const text = JSON.stringify(texturing());
    assert.equal(Object.keys(readApiWorkflow(text, 'a.json')).length, 6);
    assert.equal(Object.keys(readApiWorkflow(JSON.stringify({ prompt: texturing() }), 'a.json')).length, 6);
  });

  it("explains a file saved with the normal Save instead of Export (API)", () => {
    assert.throws(() => readApiWorkflow(JSON.stringify({ nodes: [], links: [] }), 'ui.json'), /Export \(API\)/);
    assert.throws(() => readApiWorkflow('not json', 'x.json'), ComfyError);
  });
});

describe("findInputs and checkInputs", () => {
  it("finds inputs by node title and by marker", () => {
    assert.deepEqual([...findInputs(texturing())].sort(), ['image', 'mesh', 'prompt']);
  });

  it("says what is missing and how to add it", () => {
    const workflow = texturing();
    delete workflow['1']._meta;
    assert.throws(() => checkInputs(workflow, ['mesh', 'image'], 'tex.json'), /no place for the mesh.*"Brikstep mesh"/);
  });
});

describe("fillWorkflow", () => {
  it("fills marked nodes and markers, gives every seed its own value, and leaves the original alone", () => {
    const original = texturing();
    const filled = fillWorkflow(original, { mesh: '3d/hero.glb', image: 'hero.png', prompt: 'green frog knight' }, 100);
    assert.equal(filled['1'].inputs.model_file, '3d/hero.glb');
    assert.equal(filled['2'].inputs.image, 'hero.png');
    assert.equal(filled['3'].inputs.text, 'a green frog knight, game asset');
    assert.deepEqual([filled['4'].inputs.seed, filled['5'].inputs.noise_seed], [100, 101]);
    assert.deepEqual(filled['3'].inputs.clip, ['9', 0], 'links to other nodes are kept');
    assert.equal(original['1'].inputs.model_file, '3d/old.glb');
  });

  it("puts the crop into a node titled Brikstep crop", () => {
    const workflow: ApiWorkflow = { '5': { class_type: 'ImageCrop', inputs: { image: ['4', 0], x: 0, y: 0, width: 1, height: 1 }, _meta: { title: 'Brikstep crop' } } };
    const filled = fillWorkflow(workflow, { crop: { x: 10.4, y: 20, width: 300, height: 400 } }, 1);
    assert.deepEqual(filled['5'].inputs, { image: ['4', 0], x: 10, y: 20, width: 300, height: 400 });
  });

  it("explains a titled node that has nowhere to put the value", () => {
    const workflow: ApiWorkflow = { '1': { class_type: 'KSampler', inputs: { steps: 4 }, _meta: { title: 'Brikstep image' } } };
    assert.throws(() => fillWorkflow(workflow, { image: 'a.png' }, 1), /no setting Brikstep can put the image in/);
  });
});

describe("results", () => {
  it("collects files from every kind of save node and prefers saved files over previews", () => {
    const files = filesInOutputs({
      '7': { images: [{ filename: 'preview.png', subfolder: '', type: 'temp' }] },
      '6': { '3d': [{ filename: 'out_00001_.glb', subfolder: '3d', type: 'output' }], camera_info: [null] },
      '8': { images: [{ filename: 'final.png', subfolder: '', type: 'output' }] },
    });
    assert.equal(files.length, 3);
    assert.equal(pickResult(files, ['.png'])?.filename, 'final.png');
    assert.equal(pickResult(files, ['.glb'])?.subfolder, '3d');
    assert.equal(pickResult(files, ['.obj']), undefined);
  });
});

describe("starterWorkflow", () => {
  it("gives each built-in step a starting point that passes its own checks", () => {
    for (const op of ['generate_concept_art', 'generate_tpose', 'generate_model'] as const) {
      const workflow = readApiWorkflow(JSON.stringify(starterWorkflow(op, 'model.safetensors')), `${op}.json`);
      checkInputs(workflow, IMAGE_STEP_IO[op].needs, `${op}.json`);
    }
    assert.ok(findInputs(starterWorkflow('generate_tpose', 'm')).has('crop'));
  });
});

describe("describeRejection", () => {
  it("turns ComfyUI's validation errors into one line per problem", () => {
    const body = JSON.stringify({ error: { message: 'Prompt outputs failed validation' }, node_errors: {
      '1': { class_type: 'CheckpointLoaderSimple', errors: [{ message: 'Value not in list', details: "ckpt_name: 'missing.safetensors' not in [...]" }] } } });
    assert.equal(describeRejection(body), "CheckpointLoaderSimple (node 1): Value not in list – ckpt_name: 'missing.safetensors' not in [...]");
    assert.equal(describeRejection('<html>'), undefined);
  });
});
