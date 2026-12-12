// Tests for src/ai/imageOperations.ts: which ComfyUI model runs each image step.

import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import { imageWithDefaults, DEFAULT_IMAGE_OPERATION_SETTINGS, IMAGE_OPERATION_NAMES, IMAGE_MODEL_KIND } from "../ai/imageOperations";

describe("imageWithDefaults", () => {
  it("fills in the tested models when nothing is set", () => {
    assert.deepEqual(imageWithDefaults(undefined), DEFAULT_IMAGE_OPERATION_SETTINGS);
  });

  it("keeps a chosen model and refuses any provider but ComfyUI", () => {
    const settings = imageWithDefaults({ generate_concept_art: { provider: 'ollama' as never, model: ' my-flux.safetensors ' }, generate_tpose: { model: '' } });
    assert.deepEqual(settings.generate_concept_art, { provider: 'comfyui', model: 'my-flux.safetensors' });
    assert.deepEqual(settings.generate_tpose, DEFAULT_IMAGE_OPERATION_SETTINGS.generate_tpose);
  });

  it("names a ComfyUI model folder for every step with a built-in workflow, and none for texturing", () => {
    for (const name of IMAGE_OPERATION_NAMES.filter(n => n !== 'texture_model')) { assert.ok(IMAGE_MODEL_KIND[name]?.folder); }
    assert.equal(IMAGE_MODEL_KIND.texture_model, undefined);
  });

  it("keeps a chosen custom workflow", () => {
    assert.equal(imageWithDefaults({ texture_model: { workflow: ' comfy/texture.json ' } }).texture_model.workflow, 'comfy/texture.json');
    assert.equal(imageWithDefaults(undefined).generate_tpose.workflow, undefined);
  });
});
