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
  export function chosenValue(p: EntityPipeline, step: PipelineStepId): string | undefined
  export async function generateConceptArtOptions(p: EntityPipeline, count: number, render: (prompt: string, seed: number) => Promise<string>): Promise<PipelineOption[]>
src/ui/panelHtml.ts:
  export function panelHtml(nonce: string): string
src/ui/pipelineHtml.ts:
  export function pipelineHtml(nonce: string, cspSource: string): string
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
    let response: Response;
    try {
      response = await fetch(`${this.host}/prompt`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: workflow })
      });
    } catch {
      throw new Error('ComfyUI is not reachable at ' + this.host + '. Is it running?');
    }

    if (!response.ok) {
      throw new Error('ComfyUI rejected the workflow: ' + await response.text());
    }

    // Fix 1: Cast the response to the expected shape
    const data = (await response.json()) as { prompt_id: string };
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

    // Fix 2: Define the shape of the history response
    interface ComfyHistoryEntry { status?: { status_str?: string }; outputs?: Record<string, { images?: ComfyImageRef[] }>; }
    while (Date.now() - startTime < timeoutMs) {
      const response = await fetch(`${this.host}/history/${promptId}`);
      const history = (await response.json()) as Record<string, ComfyHistoryEntry>;
      const entry = history[promptId];

      // Fix 3: Check for an error status first
      if (entry?.status?.status_str === 'error') {
        throw new Error('ComfyUI failed to generate the image');
      }

      if (entry?.outputs) {
        const images: ComfyImageRef[] = [];
        for (const output of Object.values(entry.outputs)) {
          if (output.images) {
            images.push(...output.images);
          }
        }
        if (images.length > 0) {
          return images;
        }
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

=== CONTEXT src/pipeline/pipeline.ts ===
/**
 * This file defines the data model and functions for the 'Description-to-3D-model pipeline'.
 * The pipeline consists of nine steps, each with options and a chosen option.
 * The pipeline allows users to iteratively refine the generation of a 3D model from a description.
 * Each step has a unique ID, label, and description. Options are stored with timestamps,
 * and the pipeline can advance or go back while maintaining the user's choices.
 */

// Import necessary types and interfaces
import { Entity } from '../model/designDocument';
import { Backend } from '../ai/operations';

// Define the type for pipeline step IDs
/**
 * Type representing the unique IDs of the pipeline steps.
 */
export type PipelineStepId = 'prompt' | 'conceptArt' | 'conceptSelection' | 'tPose' | 'model3d' | 'modelSelection' | 'skeleton' | 'skinning' | 'refinement';

// Define the pipeline steps with their labels and descriptions
/**
 * Array of pipeline steps with their IDs, labels, and descriptions.
 */
export const PIPELINE_STEPS: { id: PipelineStepId; label: string; description: string }[] = [
  { id: 'prompt', label: 'Description to prompt', description: 'Convert the entity description into a concise image-generation prompt.' },
  { id: 'conceptArt', label: 'Prompt to concept art', description: 'Generate concept art based on the prompt.' },
  { id: 'conceptSelection', label: 'Concept art selection', description: 'Select the best concept art from the generated options.' },
  { id: 'tPose', label: 'Concept art to T-pose', description: 'Create a T-pose model from the selected concept art.' },
  { id: 'model3d', label: 'T-pose to 3D model', description: 'Generate a full-body 3D model from the T-pose.' },
  { id: 'modelSelection', label: 'Model selection', description: 'Select the best 3D model from the generated options.' },
  { id: 'skeleton', label: 'Skeleton', description: 'Create a skeleton for the 3D model.' },
  { id: 'skinning', label: 'Skinning proposal', description: 'Propose a skinning for the 3D model.' },
  { id: 'refinement', label: 'Refinement', description: 'Refine the 3D model based on the proposed skinning.' },
];

// Define the interface for pipeline options
/**
 * Interface representing an option in the pipeline.
 */
export interface PipelineOption {
  id: string; // Unique ID for the option
  value: string; // Value of the option (text for prompt, file path for other steps)
  createdAt: string; // Timestamp when the option was created
}

// Define the interface for an entity pipeline
/**
 * Interface representing the pipeline for a specific entity.
 */
export interface EntityPipeline {
  entityId: string; // ID of the entity the pipeline is for
  currentStep: PipelineStepId; // Current step in the pipeline
  options: Partial<Record<PipelineStepId, PipelineOption[]>>; // Options for each step
  chosen: Partial<Record<PipelineStepId, string>>; // Chosen option for each step
}

// Module-level counter to avoid option ID collisions
let optionCounter = 0;

// Function to create a new entity pipeline
/**
 * Creates a new entity pipeline starting at the 'prompt' step with no options.
 * @param entityId - The ID of the entity the pipeline is for.
 * @returns A new EntityPipeline instance.
 */
export function createEntityPipeline(entityId: string): EntityPipeline {
  return {
    entityId,
    currentStep: 'prompt',
    options: {},
    chosen: {},
  };
}

// Function to add an option to a pipeline step
/**
 * Adds an option to a pipeline step.
 * @param p - The entity pipeline to add the option to.
 * @param step - The step ID to add the option to.
 * @param value - The value of the option.
 * @returns The newly added PipelineOption.
 */
export function addOption(p: EntityPipeline, step: PipelineStepId, value: string): PipelineOption {
  const optionId = `${step}-${Date.now()}-${++optionCounter}`;
  const option: PipelineOption = {
    id: optionId,
    value,
    createdAt: new Date().toISOString(),
  };

  if (!p.options[step]) {
    p.options[step] = [];
  }

  p.options[step]!.push(option);
  return option;
}

// Function to choose an option for a pipeline step
/**
 * Chooses an option for a pipeline step.
 * @param p - The entity pipeline to choose the option in.
 * @param step - The step ID to choose the option for.
 * @param optionId - The ID of the option to choose.
 * @throws Will throw an error if the option ID is not found among the step's options.
 */
export function chooseOption(p: EntityPipeline, step: PipelineStepId, optionId: string): void {
  const options = p.options[step];
  if (!options || !options.some(option => option.id === optionId)) {
    throw new Error('Option not found');
  }

  p.chosen[step] = optionId;
}

// Function to advance to the next step in the pipeline
/**
 * Advances to the next step in the pipeline.
 * @param p - The entity pipeline to advance.
 * @throws Will throw an error if there are options but none chosen, or if already at the last step.
 */
export function advance(p: EntityPipeline): void {
  if (p.options[p.currentStep] && !p.chosen[p.currentStep]) {
    throw new Error('Choose an option before continuing');
  }

  const currentStepIndex = PIPELINE_STEPS.findIndex(step => step.id === p.currentStep);
  if (currentStepIndex === -1) {
    throw new Error('Invalid current step');
  }

  if (currentStepIndex < PIPELINE_STEPS.length - 1) {
    p.currentStep = PIPELINE_STEPS[currentStepIndex + 1].id;
  } else {
    throw new Error('Already at the last step');
  }
}

// Function to go back to the previous step in the pipeline
/**
 * Goes back to the previous step in the pipeline.
 * @param p - The entity pipeline to go back.
 * @throws Will throw an error if already at the first step.
 */
export function goBack(p: EntityPipeline): void {
  const currentStepIndex = PIPELINE_STEPS.findIndex(step => step.id === p.currentStep);
  if (currentStepIndex === -1) {
    throw new Error('Invalid current step');
  }

  if (currentStepIndex > 0) {
    p.currentStep = PIPELINE_STEPS[currentStepIndex - 1].id;
  } else {
    throw new Error('Already at the first step');
  }
}

// Function to build the prompt request for the LLM
/**
 * Builds the prompt request for the LLM to generate a prompt.
 * @param entity - The entity to generate the prompt for.
 * @param gameName - The name of the game for style.
 * @returns The instruction sent to the LLM.
 */
export function buildPromptRequest(entity: Entity, gameName: string): string {
  return `Generate a concise image-generation prompt for a full-body character on a plain background based on the following entity description:
Name: ${entity.name}
Description: ${entity.description}
Visual Hints: ${entity.visualHints.join(', ')}
Animations: ${entity.animations.join(', ')}
Game Style: ${gameName}
Reply with the prompt only, without any explanation.`;
}

// Function to generate a prompt option using the backend
/**
 * Generates a prompt option using the backend.
 * @param p - The entity pipeline to generate the prompt for.
 * @param entity - The entity to generate the prompt for.
 * @param gameName - The name of the game for style.
 * @param backend - The backend to generate the prompt with.
 * @returns A promise that resolves to the generated PipelineOption.
 */
export async function generatePromptOption(p: EntityPipeline, entity: Entity, gameName: string, backend: Backend): Promise<PipelineOption> {
  const prompt = buildPromptRequest(entity, gameName);
  const response = await backend.generate(prompt);
  const trimmedResponse = response.trim();
  return addOption(p, 'prompt', trimmedResponse);
}

// Function to get the value of the chosen option for a step
/**
 * Returns the value of the chosen option for a given step.
 * @param p - The entity pipeline to get the chosen value from.
 * @param step - The step ID to get the chosen value for.
 * @returns The value of the chosen option, or undefined if nothing is chosen.
 */
export function chosenValue(p: EntityPipeline, step: PipelineStepId): string | undefined {
  const chosenOptionId = p.chosen[step];
  if (!chosenOptionId) {
    return undefined;
  }

  const options = p.options[step];
  if (!options) {
    return undefined;
  }

  const chosenOption = options.find(option => option.id === chosenOptionId);
  return chosenOption ? chosenOption.value : undefined;
}

// Function to generate concept art options
/**
 * Generates concept art options by rendering images based on the chosen prompt.
 * @param p - The entity pipeline to generate concept art options for.
 * @param count - The number of concept art options to generate.
 * @param render - A function that takes a prompt and a seed, and returns a promise that resolves to the path of the saved image file.
 * @returns A promise that resolves to an array of new PipelineOption instances.
 * @throws Will throw an error if there is no chosen prompt.
 */
export async function generateConceptArtOptions(p: EntityPipeline, count: number, render: (prompt: string, seed: number) => Promise<string>): Promise<PipelineOption[]> {
  const prompt = chosenValue(p, 'prompt');
  if (!prompt) {
    throw new Error('Choose a prompt first');
  }

  const newOptions: PipelineOption[] = [];
  for (let i = 0; i < count; i++) {
    const seed = Math.floor(Math.random() * 2147483647);
    const imagePath = await render(prompt, seed);
    const option = addOption(p, 'conceptArt', imagePath);
    newOptions.push(option);
  }

  return newOptions;
}

=== END src/pipeline/pipeline.ts ===

=== CURRENT src/extension.ts ===
// This file is the entry point for the Brikstep VS Code extension. It handles the activation and deactivation
// of the extension, registers commands, and provides webview views for the game design and entity pipeline.
// The activation function is called by VS Code when certain activation events specified in package.json occur.
// The deactivate function is called when the extension is being unloaded, allowing for cleanup.
// This file sets up two sidebar views (Game Design and Entity Pipeline), five commands (new, open, save, export, preset),
// and maintains an in-memory design document that is updated and persisted through these views and commands.

import * as vscode from 'vscode';
import { panelHtml } from './ui/panelHtml';
import { pipelineHtml } from './ui/pipelineHtml';
import { loadDesignFile, saveDesignFile } from './storage';
import { DesignDocument, Entity, createEmptyDesign, addEntity, addLevel, addArea, setMusic, removeLevelNode, updateEntity, reParentEntity, removeEntity } from './model/designDocument';
import { createPreset, presetNames } from './model/presets';
import { exportMarkdown } from './export';
import { OPERATION_NAMES, OPERATION_LABELS, PROVIDER_LABELS, withDefaults, listOllamaModels, OperationName, ProviderName, createBackend } from './ai/operations';
import { EntityPipeline, generatePromptOption, PIPELINE_STEPS, createEntityPipeline, chooseOption, advance, goBack } from './pipeline/pipeline';

let currentDesign: DesignDocument = createEmptyDesign();
let currentView: vscode.WebviewView | undefined;
let ollamaModels: string[] = [];

// Define TEXT_FIELDS constant with relevant fields for the design document.
const TEXT_FIELDS = ['name', 'pitch', 'coreLoop', 'genre', 'audience', 'tone', 'perspective', 'controls', 'engine', 'multiplayerModel', 'progressionAndEconomy', 'winLoseAndSaveRules', 'storyAndWorldSetting', 'scopeAndMilestones'];

/**
 * Interface describing messages from the webview.
 */
interface WebviewMessage {
  command: string;
  field?: string;
  value?: string;
  name?: string;
  id?: string;
  newParentId?: string;
  parentId?: string;
  path?: number[];
  changes?: Partial<Omit<Entity, 'id' | 'parentId'>>;
  operation?: string;
  provider?: string;
  model?: string;
  entityId?: string;
  optionId?: string;
}

/**
 * Reads AI settings from the user's settings.json.
 * @returns An object containing the Ollama host and operation settings.
 */
function readAiSettings() {
  const config = vscode.workspace.getConfiguration('brikstep');
  const ollamaHost = config.get<string>('ollamaHost', 'http://localhost:11434');
  const operations = withDefaults(config.get('operations'));
  return { ollamaHost, operations };
}

/**
 * A WebviewViewProvider for the Game Design view.
 */
class GameDesignViewProvider implements vscode.WebviewViewProvider {
  constructor(private readonly _extensionUri: vscode.Uri) {}

  /**
   * Resolves the webview view by setting its options and HTML content, and registering message handlers.
   * @param webviewView - The webview view to resolve.
   */
  resolveWebviewView(webviewView: vscode.WebviewView) {
    webviewView.webview.options = {
      enableScripts: true, // Enables scripts in the webview, allowing for interactive content.
    };

    const nonce = getNonce();
    webviewView.webview.html = panelHtml(nonce); // Sets the HTML content of the webview.

    const handler = async (message: WebviewMessage) => {
      try {
        switch (message.command) {
          case 'ready':
            const settings = readAiSettings();
            ollamaModels = await listOllamaModels(settings.ollamaHost);
            updateWebviewState();
            break;
          case 'setPreset':
            currentDesign = createPreset(message.value ?? 'Blank');
            updateWebviewState();
            break;
          case 'setField':
            if (TEXT_FIELDS.includes(message.field ?? '')) {
              (currentDesign as any)[message.field!] = message.value ?? '';
              updateWebviewState();
            }
            break;
          case 'setList':
            if (message.field === 'designPillars' || message.field === 'globalSystems') {
              (currentDesign as any)[message.field!] = (message.value ?? '').split('\n').map(p => p.trim()).filter(p => p.length > 0);
              updateWebviewState();
            }
            break;
          case 'addLevel':
            if (message.name) {
              addLevel(currentDesign, message.name);
              updateWebviewState();
            }
            break;
          case 'addArea':
            if (message.path && message.name) {
              addArea(currentDesign, message.path, message.name);
              updateWebviewState();
            }
            break;
          case 'setMusic':
            if (message.path && message.value !== undefined) {
              setMusic(currentDesign, message.path, message.value);
              updateWebviewState();
            }
            break;
          case 'removeLevelNode':
            if (message.path) {
              removeLevelNode(currentDesign, message.path);
              updateWebviewState();
            }
            break;
          case 'addEntity':
            if (message.name !== undefined) {
              const newEntity: Entity = {
                id: Date.now().toString(36),
                name: message.name,
                description: '',
                visualHints: [],
                animations: [],
                soundEffects: [],
                mechanics: {},
                parentId: message.parentId
              };
              addEntity(currentDesign, newEntity);
              updateWebviewState();
            }
            break;
          case 'updateEntity':
            if (message.id && message.changes) {
              updateEntity(currentDesign, message.id, message.changes);
              updateWebviewState();
            }
            break;
          case 'reParentEntity':
            if (message.id !== undefined) {
              reParentEntity(currentDesign, message.id, message.newParentId);
              updateWebviewState();
            }
            break;
          case 'removeEntity':
            if (message.id) {
              removeEntity(currentDesign, message.id);
              updateWebviewState();
            }
            break;
          case 'runCommand':
            if (message.value && ['brikstep.new', 'brikstep.open', 'brikstep.save', 'brikstep.exportMarkdown'].includes(message.value)) {
              vscode.commands.executeCommand(message.value);
            }
            break;
          case 'setOperation':
            if (OPERATION_NAMES.includes(message.operation as OperationName) && PROVIDER_LABELS[message.provider as ProviderName]) {
              const settings = readAiSettings();
              const operations = { ...settings.operations };
              operations[message.operation as OperationName] = { provider: message.provider as ProviderName, model: message.model ?? '' };
              await vscode.workspace.getConfiguration('brikstep').update('operations', operations, vscode.ConfigurationTarget.Global);
              updateWebviewState();
            }
            break;
          case 'refreshModels':
            ollamaModels = await listOllamaModels(readAiSettings().ollamaHost);
            updateWebviewState();
            break;
        }
      } catch (error) {
        vscode.window.showErrorMessage((error as Error).message);
      }
    };

    const subscription = webviewView.webview.onDidReceiveMessage(handler); // Registers a message handler for messages from the webview.
    webviewView.onDidDispose(() => {
      subscription.dispose(); // Cleans up the message handler when the webview is disposed.
      currentView = undefined;
    });

    currentView = webviewView;
    updateWebviewState(); // Updates the webview state with the current design document.
  }
}

/**
 * A WebviewViewProvider for the Entity Pipeline view.
 */
class EntityPipelineViewProvider implements vscode.WebviewViewProvider {
  /**
   * Resolves the webview view by setting its HTML content.
   * @param webviewView - The webview view to resolve.
   */
  resolveWebviewView(webviewView: vscode.WebviewView) {
    webviewView.webview.options = {
      enableScripts: true, // Enables scripts in the webview, allowing for interactive content.
    };

    const nonce = getNonce();
    webviewView.webview.html = pipelineHtml(nonce); // Sets the HTML content of the webview.

    const handler = async (message: WebviewMessage) => {
      try {
        pipelineError = undefined; // Clear any previous error message.

        switch (message.command) {
          case 'pipelineReady':
            updatePipelineState();
            break;
          case 'pipelineSelectEntity':
            selectedPipelineEntityId = message.entityId;
            updatePipelineState();
            break;
          case 'pipelineGeneratePrompt':
            if (selectedPipelineEntityId) {
              const entity = currentDesign.entities.find(e => e.id === selectedPipelineEntityId);
              if (entity) {
                pipelineBusy = true;
                updatePipelineState();

                const settings = readAiSettings();
                const backend = createBackend(settings.operations.describe_entity, settings.ollamaHost);
                await generatePromptOption(getPipeline(selectedPipelineEntityId), entity, currentDesign.name, backend);
              }
            }
            break;
          case 'pipelineChoose':
            if (selectedPipelineEntityId && message.optionId) {
              chooseOption(getPipeline(selectedPipelineEntityId), getPipeline(selectedPipelineEntityId).currentStep, message.optionId);
            }
            break;
          case 'pipelineBack':
            if (selectedPipelineEntityId) {
              goBack(getPipeline(selectedPipelineEntityId));
            }
            break;
          case 'pipelineNext':
            if (selectedPipelineEntityId) {
              advance(getPipeline(selectedPipelineEntityId));
            }
            break;
        }
      } catch (error) {
        pipelineError = String(error); // Set the error message.
      } finally {
        pipelineBusy = false; // Ensure pipelineBusy is reset.
        updatePipelineState(); // Update the pipeline state after handling the message.
      }
    };

    const subscription = webviewView.webview.onDidReceiveMessage(handler); // Registers a message handler for messages from the webview.
    webviewView.onDidDispose(() => {
      subscription.dispose(); // Cleans up the message handler when the webview is disposed.
      pipelineView = undefined;
    });

    pipelineView = webviewView;
    updatePipelineState(); // Initialize the pipeline state.
  }
}

/**
 * Generates a nonce for use in Content Security Policy.
 * @returns A random nonce string.
 */
function getNonce() {
  let text = '';
  const possible = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  for (let i = 0; i < 32; i++) {
    text += possible.charAt(Math.floor(Math.random() * possible.length));
  }
  return text;
}

/**
 * Updates the webview state with the current design document and presets.
 */
function updateWebviewState() {
  if (currentView) {
    const settings = readAiSettings();
    currentView.webview.postMessage({
      type: 'state',
      design: currentDesign,
      presets: presetNames(),
      ai: {
        operations: settings.operations,
        operationLabels: OPERATION_LABELS,
        providerLabels: PROVIDER_LABELS,
        ollamaModels,
        ollamaHost: settings.ollamaHost
      }
    }); // Sends the current design document, presets, and AI settings to the webview.
  }

  updatePipelineState(); // Update the pipeline state when the design changes.
}

/**
 * Module-level state for the Entity Pipeline view.
 */
let pipelineView: vscode.WebviewView | undefined;
let selectedPipelineEntityId: string | undefined;
let pipelineBusy = false;
let pipelineError: string | undefined;

/**
 * Retrieves the pipeline for a given entity ID, creating it if it doesn't exist.
 * @param entityId - The ID of the entity.
 * @returns The pipeline for the entity.
 */
function getPipeline(entityId: string): EntityPipeline {
  if (!currentDesign.pipelines) {
    currentDesign.pipelines = {};
  }

  if (!currentDesign.pipelines[entityId]) {
    currentDesign.pipelines[entityId] = createEntityPipeline(entityId);
  }

  return currentDesign.pipelines[entityId];
}

/**
 * Updates the state of the Entity Pipeline view.
 */
function updatePipelineState() {
  if (pipelineView) {
    let selectedEntityId = selectedPipelineEntityId;

    if (!selectedEntityId || !currentDesign.entities.some(e => e.id === selectedEntityId)) {
      selectedEntityId = currentDesign.entities.length > 0 ? currentDesign.entities[0].id : undefined;
    }

    // Ensure the view and the extension agree on which entity is selected
    selectedPipelineEntityId = selectedEntityId;

    const selected = selectedEntityId ? getPipeline(selectedEntityId) : null;

    pipelineView.webview.postMessage({
      type: 'pipelineState',
      entities: currentDesign.entities.map(e => ({ id: e.id, name: e.name })),
      selectedEntityId,
      pipeline: selected,
      steps: PIPELINE_STEPS,
      busy: pipelineBusy,
      error: pipelineError
    });
  }
}

/**
 * Registers the commands for the extension.
 * @param context - The extension context.
 */
function registerCommands(context: vscode.ExtensionContext) {
  context.subscriptions.push(
    vscode.commands.registerCommand('brikstep.new', () => {
      currentDesign = createEmptyDesign(); // Creates a new empty design document.
      updateWebviewState(); // Updates the webview state.
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('brikstep.open', async () => {
      const options: vscode.OpenDialogOptions = {
        canSelectMany: false,
        openLabel: 'Open',
        filters: {
          'Design Files': ['json'],
        },
      };

      const fileUri = await vscode.window.showOpenDialog(options); // Shows an open dialog to select a design file.
      if (fileUri && fileUri[0]) {
        try {
          currentDesign = (await loadDesignFile(fileUri[0].fsPath)).design; // Loads the selected design file.
          updateWebviewState(); // Updates the webview state.
        } catch (error) {
          vscode.window.showErrorMessage(`Failed to open design file: ${(error as Error).message}`); // Shows an error message if loading fails.
        }
      }
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('brikstep.save', async () => {
      const options: vscode.SaveDialogOptions = {
        saveLabel: 'Save',
        filters: {
          'Design Files': ['json'],
        },
      };

      const fileUri = await vscode.window.showSaveDialog(options); // Shows a save dialog to save the design file.
      if (fileUri) {
        try {
          await saveDesignFile(fileUri.fsPath, { schemaVersion: 1, design: currentDesign }); // Saves the design file.
          vscode.window.showInformationMessage('Design saved successfully'); // Shows a success message.
        } catch (error) {
          vscode.window.showErrorMessage(`Failed to save design file: ${(error as Error).message}`); // Shows an error message if saving fails.
        }
      }
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('brikstep.exportMarkdown', async () => {
      const options: vscode.SaveDialogOptions = {
        saveLabel: 'Export',
        filters: {
          'Markdown Files': ['md'],
        },
      };

      const fileUri = await vscode.window.showSaveDialog(options); // Shows a save dialog to export the design as Markdown.
      if (fileUri) {
        try {
          const markdownContent = exportMarkdown(currentDesign); // Exports the design as Markdown.
          await vscode.workspace.fs.writeFile(fileUri, Buffer.from(markdownContent, 'utf8')); // Writes the Markdown content to a file.
          vscode.window.showInformationMessage('Design exported as Markdown'); // Shows a success message.
        } catch (error) {
          vscode.window.showErrorMessage(`Failed to export design as Markdown: ${(error as Error).message}`); // Shows an error message if exporting fails.
        }
      }
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('brikstep.preset', async () => {
      const selectedPreset = await vscode.window.showQuickPick(presetNames(), {
        placeHolder: 'Select a preset',
      }); // Shows a quick pick dialog to select a preset.
      if (selectedPreset) {
        currentDesign = createPreset(selectedPreset); // Creates a design document from the selected preset.
        updateWebviewState(); // Updates the webview state.
      }
    })
  );
}

/**
 * Activates the extension by registering webview view providers and commands.
 * @param context - The extension context.
 */
export function activate(context: vscode.ExtensionContext) {
  const gameDesignProvider = new GameDesignViewProvider(context.extensionUri);
  const entityPipelineProvider = new EntityPipelineViewProvider();

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider('brikstep.gameDesign', gameDesignProvider) // Registers the Game Design view provider.
  );

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider('brikstep.entityPipeline', entityPipelineProvider) // Registers the Entity Pipeline view provider.
  );

  registerCommands(context); // Registers the extension commands.
}

/**
 * Deactivates the extension.
 */
export function deactivate() {}

=== END src/extension.ts ===

=== TYPESCRIPT ERRORS IN src/extension.ts ===
src/extension.ts(205,32): error TS2554: Expected 2 arguments, but got 1.
=== END ERRORS ===

Task for src/extension.ts:
Connect pipeline step 2 to ComfyUI. Keep everything else and all comments; comment the new code for a beginner.
1. Imports: ComfyClient, buildFluxWorkflow from './ai/comfyui'; chosenValue, generateConceptArtOptions from './pipeline/pipeline'; `import * as fs from 'fs'; import * as path from 'path';`.
2. Module-level `let imageStorageDir: string | undefined;`. In activate, set it to path.join(context.globalStorageUri.fsPath, 'images'), and pass context.globalStorageUri to the EntityPipelineViewProvider constructor (`constructor(private readonly storageUri: vscode.Uri)`). Comment that globalStorageUri is a private folder VS Code gives each extension.
3. In resolveWebviewView: set webviewView.webview.options = { enableScripts: true, localResourceRoots: [this.storageUri] } and html = pipelineHtml(getNonce(), webviewView.webview.cspSource). Comment that localResourceRoots lists the folders the view may load files from.
4. In updatePipelineState, add to the posted message: chosenPrompt: selected ? chosenValue(selected, 'prompt') ?? '' : '', and imageUris: an object mapping each 'conceptArt' option id of the selected pipeline to pipelineView.webview.asWebviewUri(vscode.Uri.file(option.value)).toString(). Comment that a webview cannot open a file path directly, asWebviewUri turns it into an address it can load.
5. New message case 'pipelineGenerateConceptArt': find the selected entity and pipeline; set pipelineBusy = true and updatePipelineState(); host = vscode.workspace.getConfiguration('brikstep').get<string>('comfyuiHost', 'http://127.0.0.1:8188'); const client = new ComfyClient(host); const dir = path.join(imageStorageDir!, entityId); fs.mkdirSync(dir, { recursive: true }); then await generateConceptArtOptions(pipeline, 4, async (prompt, seed) => { const id = await client.queue(buildFluxWorkflow(prompt, seed, 768, 1024, 'brikstep')); const [image] = await client.waitForImages(id); const data = await client.download(image); const file = path.join(dir, 'concept-' + Date.now() + '-' + seed + '.png'); fs.writeFileSync(file, data); return file; }). The existing finally block resets pipelineBusy.

Change only what the task asks, plus the comments required by the house rules. Return the complete file(s).
