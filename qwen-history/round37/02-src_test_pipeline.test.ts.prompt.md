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

=== CURRENT src/test/pipeline.test.ts ===
/**
 * This file contains tests for the functions defined in src/pipeline/pipeline.ts.
 * It uses the node:test module for testing and imports necessary types and functions from sibling modules.
 */

import { describe, it, assert } from "node:test";
import { createEntityPipeline, PIPELINE_STEPS, advance, goBack, chooseOption, generatePromptOption, buildPromptRequest, addOption, chosenValue, generateConceptArtOptions } from "../pipeline/pipeline";
import { Entity } from "../model/designDocument";

describe('Pipeline Tests', () => {
  it('PIPELINE_STEPS has 9 steps, starting with \'prompt\' and ending with \'refinement\'.', () => {
    assert.strictEqual(PIPELINE_STEPS.length, 9);
    assert.strictEqual(PIPELINE_STEPS[0].id, 'prompt');
    assert.strictEqual(PIPELINE_STEPS[8].id, 'refinement');
  });

  it('createEntityPipeline starts at \'prompt\' with empty options and chosen.', () => {
    const pipeline = createEntityPipeline('entity1');
    assert.strictEqual(pipeline.currentStep, 'prompt');
    assert.deepStrictEqual(pipeline.options, {});
    assert.deepStrictEqual(pipeline.chosen, {});
  });

  it('advance throws when the current step has options but none is chosen; after chooseOption it moves to \'conceptArt\'.', () => {
    const pipeline = createEntityPipeline('entity1');
    const option = addOption(pipeline, 'prompt', 'option1');
    assert.throws(() => advance(pipeline), /Choose an option/);
    chooseOption(pipeline, 'prompt', option.id);
    advance(pipeline);
    assert.strictEqual(pipeline.currentStep, 'conceptArt');
  });

  it('advance with no options at the current step moves on (a step may be skipped for now).', () => {
    const pipeline = createEntityPipeline('entity1');
    advance(pipeline);
    assert.strictEqual(pipeline.currentStep, 'conceptArt');
  });

  it('goBack from \'prompt\' throws; goBack after an advance returns to \'prompt\' and keeps the options.', () => {
    const pipeline = createEntityPipeline('entity1');
    assert.throws(() => goBack(pipeline), /Already at the first step/);
    advance(pipeline);
    addOption(pipeline, 'conceptArt', 'option1');
    goBack(pipeline);
    assert.strictEqual(pipeline.currentStep, 'prompt');
    assert.equal(pipeline.options.conceptArt?.length, 1);
    assert.equal(pipeline.options.conceptArt?.[0].value, 'option1');
  });

  it('chooseOption with an unknown id throws.', () => {
    const pipeline = createEntityPipeline('entity1');
    assert.throws(() => chooseOption(pipeline, 'prompt', 'unknownId'), /Option not found/);
  });

  it('generatePromptOption with a fake backend stores \'a knight in armor\' as a \'prompt\' option, and buildPromptRequest includes the entity\'s name and description.', async () => {
    const pipeline = createEntityPipeline('entity1');
    const entity: Entity = {
      id: 'entity1',
      name: 'Knight',
      description: 'A brave knight in armor.',
      visualHints: ['armored', 'medieval'],
      animations: ['walk', 'run'],
      soundEffects: ['sword clash', 'horse gallop'],
      mechanics: { health: 100, speed: 20 }
    };
    const fakeBackend = { generate: async () => '  a knight in armor  ' };
    const option = await generatePromptOption(pipeline, entity, 'GameName', fakeBackend);
    assert.equal(option.value, 'a knight in armor');
    assert.equal(pipeline.options.prompt?.length, 1);
    assert.equal(pipeline.options.prompt?.[0].id, option.id);
    const promptRequest = buildPromptRequest(entity, 'GameName');
    assert.match(promptRequest, /Name: Knight/);
    assert.match(promptRequest, /Description: A brave knight in armor./);
    assert.match(promptRequest, /Reply with the prompt only, without any explanation./);
  });

  it('addOption returns different ids for two consecutive calls on the same step.', () => {
    const pipeline = createEntityPipeline('entity1');
    const option1 = addOption(pipeline, 'prompt', 'option1');
    const option2 = addOption(pipeline, 'prompt', 'option2');
    assert.notStrictEqual(option1.id, option2.id);
  });

  it('chosenValue returns undefined before choosing and the option\'s value after chooseOption.', () => {
    const pipeline = createEntityPipeline('entity1');
    const option = addOption(pipeline, 'prompt', 'option1');
    assert.strictEqual(chosenValue(pipeline, 'prompt'), undefined);
    chooseOption(pipeline, 'prompt', option.id);
    assert.strictEqual(chosenValue(pipeline, 'prompt'), 'option1');
  });

  it('generateConceptArtOptions rejects with /Choose a prompt first/ when no prompt is chosen.', async () => {
    const pipeline = createEntityPipeline('entity1');
    const fakeRender = async () => 'img.png';
    await assert.rejects(generateConceptArtOptions(pipeline, 3, fakeRender), /Choose a prompt first/);
  });

  it('generateConceptArtOptions with a chosen prompt produces 3 \'conceptArt\' options with values img1.png, img2.png, img3.png, calls render with prompt \'a knight\' each time, and every seed is a number.', async () => {
    const pipeline = createEntityPipeline('entity1');
    const option = addOption(pipeline, 'prompt', 'a knight');
    chooseOption(pipeline, 'prompt', option.id);
    const fakeRender = async (prompt: string, seed: number) => `img${calls.length + 1}.png`;
    let calls = 0;
    const options = await generateConceptArtOptions(pipeline, 3, fakeRender);
    assert.equal(options.length, 3);
    assert.equal(options[0].value, 'img1.png');
    assert.equal(options[1].value, 'img2.png');
    assert.equal(options[2].value, 'img3.png');
    assert.equal(calls, 3);
  });
});

=== END src/test/pipeline.test.ts ===

=== TYPESCRIPT ERRORS IN src/test/pipeline.test.ts ===
src/test/pipeline.test.ts(6,24): error TS2305: Module '"node:test"' has no exported member 'assert'.
src/test/pipeline.test.ts(102,76): error TS2339: Property 'length' does not exist on type 'number'.
=== END ERRORS ===

Task for src/test/pipeline.test.ts:
Two compile fixes, keep everything else and all comments:
1. node:test has no `assert`. Change the first import to `import { describe, it } from 'node:test';` and add `import * as assert from 'node:assert/strict';` (the same as the other test files).
2. In the generateConceptArtOptions test with 3 images, `calls` is used as a list but declared as a number, and after the function that uses it. Replace with, BEFORE fakeRender: `const calls: { prompt: string; seed: number }[] = [];` and `const fakeRender = async (prompt: string, seed: number) => { calls.push({ prompt, seed }); return 'img' + calls.length + '.png'; };`. Then assert calls.length is 3, every call's prompt is 'a knight', and every seed has typeof 'number'.

Change only what the task asks, plus the comments required by the house rules. Return the complete file(s).
