### FILE: src/test/comfyui.test.ts
```typescript
/**
 * This file contains tests for the ComfyUI module, which provides a client for interacting with a local
 * image-generation server. The tests use the node:test framework and stub the global fetch function
 * to simulate network requests.
 */

import { describe, it, beforeEach, afterEach } from "node:test";
import * as assert from "node:assert/strict";
import { ComfyClient, buildFluxWorkflow, generateImages } from "../ai/comfyui";

let originalFetch: typeof fetch;

beforeEach(() => {
  originalFetch = globalThis.fetch;
  globalThis.fetch = jest.fn() as unknown as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe('buildFluxWorkflow', () => {
  it('should build a workflow with the correct prompt, seed, width, height, and model', () => {
    const workflow = buildFluxWorkflow('a knight', 7);
    assert.strictEqual(workflow['2'].inputs.text, 'a knight');
    assert.strictEqual(workflow['5'].inputs.seed, 7);
    assert.strictEqual(workflow['5'].inputs.steps, 4);
    assert.strictEqual(workflow['4'].inputs.width, 768);
    assert.strictEqual(workflow['4'].inputs.height, 1024);
    assert.strictEqual(workflow['1'].inputs.ckpt_name, 'flux1-schnell-fp8.safetensors');
  });
});

describe('ComfyClient', () => {
  describe('queue', () => {
    it('should post to the correct URL and return the prompt_id', async () => {
      const client = new ComfyClient('http://h:1/');
      const workflow = buildFluxWorkflow('a knight', 7);
      const mockResponse = { ok: true, json: async () => ({ prompt_id: 'abc' }) };
      (globalThis.fetch as jest.Mock).mockResolvedValue(mockResponse);

      const promptId = await client.queue(workflow);
      assert.strictEqual(promptId, 'abc');
      assert.deepStrictEqual((globalThis.fetch as jest.Mock).mock.calls[0][0], 'http://h:1/prompt');
      assert.deepStrictEqual((globalThis.fetch as jest.Mock).mock.calls[0][1], {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: workflow })
      });
    });

    it('should reject with /not reachable/ when fetch rejects', async () => {
      const client = new ComfyClient('http://h:1/');
      const workflow = buildFluxWorkflow('a knight', 7);
      (globalThis.fetch as jest.Mock).mockRejectedValue(new Error('Network error'));

      try {
        await client.queue(workflow);
        assert.fail('Expected to throw');
      } catch (error) {
        assert.match(error.message, /not reachable/);
      }
    });
  });

  describe('waitForImages', () => {
    it('should return the images once history has outputs', async () => {
      const client = new ComfyClient('http://h:1/');
      const mockFirstResponse = { ok: true, json: async () => ({}) };
      const mockSecondResponse = {
        ok: true,
        json: async () => ({
          abc: {
            status: { status_str: 'success' },
            outputs: { '7': { images: [{ filename: 'f.png', subfolder: '', type: 'output' }] } }
          }
        })
      };
      (globalThis.fetch as jest.Mock).mockResolvedValueOnce(mockFirstResponse).mockResolvedValueOnce(mockSecondResponse);

      const images = await client.waitForImages('abc', 5000, 1);
      assert.strictEqual(images.length, 1);
      assert.strictEqual(images[0].filename, 'f.png');
      assert.strictEqual((globalThis.fetch as jest.Mock).mock.calls.length, 2);
    });

    it('should reject with /failed/ when history reports status_str "error"', async () => {
      const client = new ComfyClient('http://h:1/');
      const mockResponse = {
        ok: true,
        json: async () => ({
          abc: {
            status: { status_str: 'error' },
            outputs: {}
          }
        })
      };
      (globalThis.fetch as jest.Mock).mockResolvedValue(mockResponse);

      try {
        await client.waitForImages('abc', 5000, 1);
        assert.fail('Expected to throw');
      } catch (error) {
        assert.match(error.message, /failed/);
      }
    });
  });

  describe('download', () => {
    it('should request a URL containing /view? and return a Buffer', async () => {
      const client = new ComfyClient('http://h:1/');
      const imageRef = { filename: 'f.png', subfolder: '', type: 'output' };
      const mockResponse = { ok: true, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer };
      (globalThis.fetch as jest.Mock).mockResolvedValue(mockResponse);

      const image = await client.download(imageRef);
      assert.deepStrictEqual(image, Buffer.from([1, 2, 3]));
      assert.deepStrictEqual((globalThis.fetch as jest.Mock).mock.calls[0][0], 'http://h:1/view?filename=f.png&subfolder=&type=output');
    });
  });
});

describe('generateImages', () => {
  it('should queue workflows and download images', async () => {
    const client = new ComfyClient('http://h:1/');
    const workflows = [buildFluxWorkflow('a knight', 7)];
    const mockQueueResponse = { ok: true, json: async () => ({ prompt_id: 'abc' }) };
    const mockWaitForImagesResponse = {
      ok: true,
      json: async () => ({
        abc: {
          status: { status_str: 'success' },
          outputs: { '7': { images: [{ filename: 'f.png', subfolder: '', type: 'output' }] } }
        }
      })
    };
    const mockDownloadResponse = { ok: true, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer };
    (globalThis.fetch as jest.Mock).mockResolvedValueOnce(mockQueueResponse).mockResolvedValueOnce(mockWaitForImagesResponse).mockResolvedValueOnce(mockDownloadResponse);

    const images = await generateImages(client, workflows);
    assert.strictEqual(images.length, 1);
    assert.deepStrictEqual(images[0], Buffer.from([1, 2, 3]));
    assert.strictEqual((globalThis.fetch as jest.Mock).mock.calls.length, 3);
  });
});
```

<!-- done: tokens=1447 seconds=192 -->
