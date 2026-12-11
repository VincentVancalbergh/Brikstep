House rules for Brikstep (a VS Code extension written in TypeScript):
- Keep every existing `export` keyword. Anything another file imports must be exported.
- Tests live in src/test/ and import siblings with paths like "../storage" and "../model/designDocument" (never "../src/...").
- Tests use only: import { describe, it, beforeEach, afterEach } from "node:test"; import * as assert from "node:assert/strict";
- Runtime code uses only Node built-ins and the VS Code API. Use the global fetch, never node-fetch.
- Only src/extension.ts may import "vscode".
- IMPORTS: before answering, check that every type, interface and function you use is imported at the top of
  the file from the module that exports it (see the API summary). Missing imports have been the most common error.
- COMMENTS: the maker is new to TypeScript and VS Code extensions. Start the file with a short comment that explains
  what the file is for and how it fits into the extension. Give every exported function, interface and class a
  one or two sentence comment in plain English (JSDoc /** ... */ style). Add short inline comments before any
  block whose purpose is not obvious, and explain VS Code concepts (activation, commands, webviews, view providers,
  disposables, postMessage) the first time a file uses them. Do not comment trivial lines.
- Output format: for each file, a line `### FILE: <path>` and then the COMPLETE file in one fenced code block.
  Output nothing else.

=== API SUMMARY (exported symbols of each module) ===
src/export.ts:
  export function exportMarkdown(doc: DesignDocument): string
src/extension.ts:
  export function activate(context: vscode.ExtensionContext)
  export function deactivate() {}
src/storage.ts:
  export interface DesignFile
  export function parseDesign(json: string): DesignFile
  export function serializeDesign(designFile: DesignFile): string
  export async function loadDesignFile(filePath: string): Promise<DesignFile>
  export async function saveDesignFile(filePath: string, designFile: DesignFile): Promise<void>
src/ai/comfyui.ts:
  export interface ComfyImageRef
  export function buildFluxWorkflow(prompt: string, seed: number, width = 768, height = 1024, filenamePrefix = 'brikstep'): Record<string, unknown>
  export class ComfyClient
  export async function generateImages(client: ComfyClient, workflows: Record<string, unknown>[], pollMs = 2000): Promise<Buffer[]>
src/ai/operations.ts:
  export interface Backend
  export class OllamaBackend implements Backend
  export class HostedBackend implements Backend
  export type OperationName = 'draft_mechanics' | 'generate_level_description' | 'write_store_copy' | 'describe_entity';
  export const OPERATION_NAMES: OperationName[] = [
  export const OPERATION_LABELS: Record<OperationName, string> =
  export type ProviderName = 'ollama' | 'ollama-cloud' | 'claude-code' | 'codex' | 'copilot' | 'gemini';
  export const PROVIDER_LABELS: Record<ProviderName, string> =
  export interface OperationSetting
  export type OperationSettings = Record<OperationName, OperationSetting>;
  export const DEFAULT_OPERATION_SETTINGS: OperationSettings =
  export function createBackend(setting: OperationSetting, ollamaHost: string): Backend
  export function withDefaults(partial: Partial<Record<string, Partial<OperationSetting>>> | undefined): OperationSettings
  export async function listOllamaModels(ollamaHost: string): Promise<string[]>
src/model/designDocument.ts:
  export interface DesignDocument
  export interface Level
  export interface Area
  export interface Entity
  export function createEmptyDesign(): DesignDocument
  export function addEntity(doc: DesignDocument, entity: Entity): void
  export function reParentEntity(doc: DesignDocument, id: string, newParentId: string | undefined): void
  export function entityChain(doc: DesignDocument, id: string): Entity[]
  export function addLevel(doc: DesignDocument, name: string): Level
  export function addArea(doc: DesignDocument, parentPath: number[], name: string): Area
  export function setMusic(doc: DesignDocument, path: number[], music: string | undefined): void
  export function removeLevelNode(doc: DesignDocument, path: number[]): void
  export function effectiveMusic(doc: DesignDocument, path: number[]): string | undefined
  export function updateEntity(doc: DesignDocument, id: string, changes: Partial<Omit<Entity, 'id' | 'parentId'>>): void
  export function removeEntity(doc: DesignDocument, id: string): void
  export function childEntities(doc: DesignDocument, parentId?: string): Entity[]
  export function effectiveMechanics(doc: DesignDocument, id: string): { [key: string]: any }
src/model/presets.ts:
  export const presetNames = (): string[] =>
  export function createPreset(name: string): DesignDocument
src/pipeline/pipeline.ts:
  export type PipelineStepId = 'prompt' | 'conceptArt' | 'conceptSelection' | 'tPose' | 'model3d' | 'modelSelection' | 'skeleton' | 'skinning' | 'refinement';
  export const PIPELINE_STEPS: { id: PipelineStepId; label: string; description: string }[] = [
  export interface PipelineOption
  export interface EntityPipeline
  export function createEntityPipeline(entityId: string): EntityPipeline
  export function addOption(p: EntityPipeline, step: PipelineStepId, value: string): PipelineOption
  export function chooseOption(p: EntityPipeline, step: PipelineStepId, optionId: string): void
  export function advance(p: EntityPipeline): void
  export function goBack(p: EntityPipeline): void
  export function buildPromptRequest(entity: Entity, gameName: string): string
  export async function generatePromptOption(p: EntityPipeline, entity: Entity, gameName: string, backend: Backend): Promise<PipelineOption>
src/ui/panelHtml.ts:
  export function panelHtml(nonce: string): string
src/ui/pipelineHtml.ts:
  export function pipelineHtml(nonce: string): string
=== END API SUMMARY ===

=== CONTEXT src/ai/comfyui.ts ===
/**
 * This file contains a client for ComfyUI, a local image-generation server used by Brikstep.
 * ComfyUI runs on http://127.0.0.1:8188 by default. It uses a 'workflow' which is a JSON graph
 * of numbered nodes where each input either holds a value or points at another node's output as [nodeId, outputIndex].
 */

/**
 * Represents a reference to an image generated by ComfyUI.
 */
export interface ComfyImageRef {
  filename: string;
  subfolder: string;
  type: string;
}

/**
 * Builds a Flux workflow for generating an image.
 * @param prompt - The text prompt for image generation.
 * @param seed - The random seed for reproducibility.
 * @param width - The width of the generated image.
 * @param height - The height of the generated image.
 * @param filenamePrefix - The prefix for the generated image filename.
 * @returns A workflow graph as a Record<string, unknown>.
 */
export function buildFluxWorkflow(prompt: string, seed: number, width = 768, height = 1024, filenamePrefix = 'brikstep'): Record<string, unknown> {
  return {
    '1': { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: 'flux1-schnell-fp8.safetensors' } }, // Loads the model
    '2': { class_type: 'CLIPTextEncode', inputs: { clip: ['1', 1], text: prompt } }, // Encodes the prompt
    '3': { class_type: 'CLIPTextEncode', inputs: { clip: ['1', 1], text: '' } }, // Empty negative prompt (FLUX schnell ignores it at cfg 1)
    '4': { class_type: 'EmptySD3LatentImage', inputs: { width, height, batch_size: 1 } }, // Blank canvas
    '5': { class_type: 'KSampler', inputs: { model: ['1', 0], positive: ['2', 0], negative: ['3', 0], latent_image: ['4', 0], seed, steps: 4, cfg: 1.0, sampler_name: 'euler', scheduler: 'simple', denoise: 1.0 } }, // 4 denoising steps
    '6': { class_type: 'VAEDecode', inputs: { samples: ['5', 0], vae: ['1', 2] } }, // Turns the result into pixels
    '7': { class_type: 'SaveImage', inputs: { images: ['6', 0], filename_prefix: filenamePrefix } } // Saves the PNG
  };
}

/**
 * A client for interacting with ComfyUI.
 */
export class ComfyClient {
  /**
   * Constructs a new ComfyClient.
   * @param host - The base URL of the ComfyUI server. Defaults to 'http://127.0.0.1:8188'.
   * Writing `private` in front of a constructor parameter creates the field automatically.
   */
  constructor(private host = 'http://127.0.0.1:8188') {
    if (this.host.endsWith('/')) {
      this.host = this.host.slice(0, -1);
    }
  }

  /**
   * Queues a workflow for execution on ComfyUI.
   * @param workflow - The workflow graph to execute.
   * @returns A promise that resolves to the prompt ID.
   */
  async queue(workflow: Record<string, unknown>): Promise<string> {
    const response = await fetch(`${this.host}/prompt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: workflow })
    });

    if (!response.ok) {
      throw new Error('ComfyUI rejected the workflow: ' + await response.text());
    }

    const data = await response.json();
    return data.prompt_id;
  }

  /**
   * Waits for images to be generated by a queued workflow.
   * @param promptId - The ID of the queued workflow.
   * @param timeoutMs - The maximum time to wait for images.
   * @param pollMs - The interval at which to poll for images.
   * @returns A promise that resolves to an array of ComfyImageRef objects.
   */
  async waitForImages(promptId: string, timeoutMs = 600000, pollMs = 2000): Promise<ComfyImageRef[]> {
    const startTime = Date.now();

    while (Date.now() - startTime < timeoutMs) {
      const response = await fetch(`${this.host}/history/${promptId}`);
      const history = await response.json();

      if (history[promptId] && history[promptId].outputs) {
        const images: ComfyImageRef[] = [];
        for (const output of history[promptId].outputs) {
          if (output.images) {
            images.push(...output.images);
          }
        }
        return images;
      }

      if (history[promptId] && history[promptId].status && history[promptId].status.status_str === 'error') {
        throw new Error('ComfyUI failed to generate the image');
      }

      await new Promise(resolve => setTimeout(resolve, pollMs));
    }

    throw new Error('Timed out waiting for ComfyUI');
  }

  /**
   * Downloads an image from ComfyUI.
   * @param image - The ComfyImageRef object for the image to download.
   * @returns A promise that resolves to the image data as a Buffer.
   */
  async download(image: ComfyImageRef): Promise<Buffer> {
    const response = await fetch(`${this.host}/view?${new URLSearchParams({ filename: image.filename, subfolder: image.subfolder, type: image.type })}`);
    return Buffer.from(await response.arrayBuffer());
  }

  /**
   * Checks if ComfyUI is available.
   * @returns A promise that resolves to true if ComfyUI is available, false otherwise.
   */
  async isAvailable(): Promise<boolean> {
    try {
      const response = await fetch(`${this.host}/system_stats`);
      return response.ok;
    } catch {
      return false;
    }
  }
}

/**
 * Generates images using a ComfyClient.
 * @param client - The ComfyClient instance to use.
 * @param workflows - An array of workflow graphs to execute.
 * @param pollMs - The interval at which to poll for images.
 * @returns A promise that resolves to an array of image data as Buffers.
 */
export async function generateImages(client: ComfyClient, workflows: Record<string, unknown>[], pollMs = 2000): Promise<Buffer[]> {
  const promptIds: string[] = [];

  for (const workflow of workflows) {
    const promptId = await client.queue(workflow);
    promptIds.push(promptId);
  }

  const images: Buffer[] = [];

  for (const promptId of promptIds) {
    const imageRefs = await client.waitForImages(promptId, undefined, pollMs);
    for (const imageRef of imageRefs) {
      const image = await client.download(imageRef);
      images.push(image);
    }
  }

  return images;
}

=== END src/ai/comfyui.ts ===

=== CURRENT src/test/comfyui.test.ts ===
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
            outputs: { '7': { images: [{ filename: 'f.png', subfolder: '', type: 'output' }] }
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
          outputs: { '7': { images: [{ filename: 'f.png', subfolder: '', type: 'output' }] }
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

=== END src/test/comfyui.test.ts ===

=== TYPESCRIPT ERRORS IN src/test/comfyui.test.ts ===
src/test/comfyui.test.ts(77,10): error TS1005: ',' expected.
src/test/comfyui.test.ts(135,8): error TS1005: ',' expected.
=== END ERRORS ===

Task for src/test/comfyui.test.ts:
Syntax fix, keep everything else and all comments: two `outputs` lines (around lines 76 and 134) are each missing one closing brace, which breaks the whole file. Each must read exactly:
`outputs: { '7': { images: [{ filename: 'f.png', subfolder: '', type: 'output' }] } }`
(outputs object, then node '7' object, then the images array: three opening braces at the object level and three closing). Check every object literal in the file for balanced braces and brackets.

Change only what the task asks, plus the comments required by the house rules. Return the complete file(s).
