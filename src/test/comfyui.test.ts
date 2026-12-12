/**
 * This file contains tests for the ComfyUI module, which provides a client for interacting with a local
 * image-generation server. The tests use the node:test framework and stub the global fetch function
 * to simulate network requests.
 */

import { describe, it, beforeEach, afterEach } from "node:test";
import * as assert from "node:assert/strict";
import { ComfyClient, buildFluxWorkflow, buildTPoseWorkflow, generateImages } from "../ai/comfyui";

let originalFetch: typeof fetch;

beforeEach(() => {
  originalFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    return {
      ok: true,
      json: async () => ({})
    };
  }) as unknown as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe('buildFluxWorkflow', () => {
  it('should build a workflow with the correct prompt, seed, width, height, and model', () => {
    const wf = buildFluxWorkflow('a knight', 7) as Record<string, { inputs: Record<string, unknown> }>;
    assert.strictEqual(wf['2'].inputs.text, 'a knight');
    assert.strictEqual(wf['5'].inputs.seed, 7);
    assert.strictEqual(wf['5'].inputs.steps, 4);
    assert.strictEqual(wf['4'].inputs.width, 768);
    assert.strictEqual(wf['4'].inputs.height, 1024);
    assert.strictEqual(wf['1'].inputs.ckpt_name, 'flux1-schnell-fp8.safetensors');
  });
});

describe('buildTPoseWorkflow', () => {
  it('crops the uploaded image, pads both sides for the arms and saves the result', () => {
    const wf = buildTPoseWorkflow('knight.png', { x: 150, y: 60, width: 480, height: 900 }, 7) as Record<string, { class_type: string; inputs: Record<string, unknown> }>;
    const byType = (type: string) => Object.entries(wf).find(([, node]) => node.class_type === type)!;
    assert.equal(byType('LoadImage')[1].inputs.image, 'knight.png');
    const [cropId, crop] = byType('ImageCrop');
    assert.deepEqual([crop.inputs.x, crop.inputs.y, crop.inputs.width, crop.inputs.height], [150, 60, 480, 900]);
    const [padId, pad] = byType('ImagePadForOutpaint');
    assert.deepEqual(pad.inputs.image, [cropId, 0]);
    assert.equal(pad.inputs.left, 192);
    assert.equal(pad.inputs.right, 192);
    assert.deepEqual(byType('ImageScaleToTotalPixels')[1].inputs.image, [padId, 0]);
    assert.equal(byType('KSampler')[1].inputs.seed, 7);
    assert.ok(byType('SaveImage'));
  });
});

describe('chosen image models', () => {
  it('both workflows load the model they are given', () => {
    const flux = buildFluxWorkflow('a knight', 1, 768, 1024, 'p', 'other-flux.safetensors') as Record<string, { class_type: string; inputs: Record<string, unknown> }>;
    assert.equal(flux['1'].inputs.ckpt_name, 'other-flux.safetensors');
    const tpose = buildTPoseWorkflow('k.png', { x: 0, y: 0, width: 100, height: 200 }, 1, 'p', 'qwen_image_edit_2511.safetensors') as Record<string, { class_type: string; inputs: Record<string, unknown> }>;
    assert.equal(tpose['1'].inputs.unet_name, 'qwen_image_edit_2511.safetensors');
  });

  it('listModels returns the files of a model folder, and [] when ComfyUI cannot be reached', async () => {
    let asked = '';
    globalThis.fetch = ((url: string) => { asked = url; return Promise.resolve({ ok: true, json: async () => ['a.safetensors'] }); }) as unknown as typeof fetch;
    try {
      assert.deepEqual(await new ComfyClient('http://h:1').listModels('checkpoints'), ['a.safetensors']);
      assert.equal(asked, 'http://h:1/models/checkpoints');
      globalThis.fetch = (() => Promise.reject(new TypeError('fetch failed'))) as unknown as typeof fetch;
      assert.deepEqual(await new ComfyClient('http://h:1').listModels('checkpoints'), []);
    } finally {
      globalThis.fetch = fetch;
    }
  });
});

describe('ComfyClient', () => {
  describe('queue', () => {
    it('should post to the correct URL and return the prompt_id', async () => {
      const client = new ComfyClient('http://h:1/');
      const wf = buildFluxWorkflow('a knight', 7) as Record<string, { inputs: Record<string, unknown> }>;
      const mockResponse = { ok: true, json: async () => ({ prompt_id: 'abc' }) };
      globalThis.fetch = (async (url: string, init?: RequestInit) => {
        assert.strictEqual(url, 'http://h:1/prompt');
        assert.deepStrictEqual(init, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt: wf })
        });
        return mockResponse;
      }) as unknown as typeof fetch;

      const promptId = await client.queue(wf);
      assert.strictEqual(promptId, 'abc');
    });

    it('should reject with /not reachable/ when fetch rejects', async () => {
      const client = new ComfyClient('http://h:1/');
      const wf = buildFluxWorkflow('a knight', 7) as Record<string, { inputs: Record<string, unknown> }>;
      globalThis.fetch = (async () => {
        throw new Error('Network error');
      }) as unknown as typeof fetch;

      await assert.rejects(client.queue(wf), /not reachable/);
    });
  });

  describe('waitForImages', () => {
    it('should return the images once history has outputs', async () => {
      const client = new ComfyClient('http://h:1/');
      let callCount = 0;
      globalThis.fetch = (async (url: string, init?: RequestInit) => {
        callCount++;
        if (callCount === 1) {
          return { ok: true, json: async () => ({}) };
        } else {
          return {
            ok: true,
            json: async () => ({
              abc: {
                status: { status_str: 'success' },
                outputs: { '7': { images: [{ filename: 'f.png', subfolder: '', type: 'output' }] } }
              }
            })
          };
        }
      }) as unknown as typeof fetch;

      const images = await client.waitForImages('abc', 5000, 1);
      assert.strictEqual(images.length, 1);
      assert.strictEqual(images[0].filename, 'f.png');
      assert.strictEqual(callCount, 2);
    });

    it('should reject with /failed/ when history reports status_str "error"', async () => {
      const client = new ComfyClient('http://h:1/');
      globalThis.fetch = (async () => {
        return {
          ok: true,
          json: async () => ({
            abc: {
              status: { status_str: 'error' },
              outputs: {}
            }
          })
        };
      }) as unknown as typeof fetch;

      await assert.rejects(client.waitForImages('abc', 5000, 1), /failed/);
    });
  });

  describe('download', () => {
    it('should request a URL containing /view? and return a Buffer', async () => {
      const client = new ComfyClient('http://h:1/');
      const imageRef = { filename: 'f.png', subfolder: '', type: 'output' };
      const mockResponse = { ok: true, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer };
      globalThis.fetch = (async (url: string, init?: RequestInit) => {
        assert.match(url, /\/view\?filename=f\.png&subfolder=&type=output/);
        return mockResponse;
      }) as unknown as typeof fetch;

      const image = await client.download(imageRef);
      assert.deepStrictEqual(image, Buffer.from([1, 2, 3]));
    });
  });
});

describe('generateImages', () => {
  it('should queue workflows and download images', async () => {
    const client = new ComfyClient('http://h:1/');
    const workflows = [buildFluxWorkflow('a knight', 7) as Record<string, { inputs: Record<string, unknown> }>] as Record<string, unknown>[];
    let callCount = 0;
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      callCount++;
      if (callCount === 1) {
        return { ok: true, json: async () => ({ prompt_id: 'abc' }) };
      } else if (callCount === 2) {
        return {
          ok: true,
          json: async () => ({
            abc: {
              status: { status_str: 'success' },
              outputs: { '7': { images: [{ filename: 'f.png', subfolder: '', type: 'output' }] } }
            }
          })
        };
      } else {
        return { ok: true, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer };
      }
    }) as unknown as typeof fetch;

    const images = await generateImages(client, workflows);
    assert.strictEqual(images.length, 1);
    assert.deepStrictEqual(images[0], Buffer.from([1, 2, 3]));
    assert.strictEqual(callCount, 3);
  });
});
