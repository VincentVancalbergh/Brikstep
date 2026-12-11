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
  export function pipelineHtml(nonce: string): string
=== END API SUMMARY ===



=== CURRENT package.json ===
{
  "name": "brikstep",
  "publisher": "local",
  "version": "0.1.0",
  "engines": {
    "vscode": "^1.90.0"
  },
  "main": "./out/extension.js",
  "activationEvents": [
    "onView:brikstep.gameDesign",
    "onView:brikstep.entityPipeline",
    "onCommand:brikstep.new",
    "onCommand:brikstep.open",
    "onCommand:brikstep.save",
    "onCommand:brikstep.exportMarkdown",
    "onCommand:brikstep.preset"
  ],
  "contributes": {
    "viewsContainers": {
      "activitybar": [
        {
          "id": "brikstep",
          "title": "Brikstep",
          "icon": "media/brikstep.svg"
        }
      ]
    },
    "views": {
      "brikstep": [
        {
          "id": "brikstep.gameDesign",
          "name": "Game Design",
          "type": "webview"
        },
        {
          "id": "brikstep.entityPipeline",
          "name": "3D Entity Pipeline",
          "type": "webview"
        }
      ]
    },
    "commands": [
      {
        "command": "brikstep.new",
        "title": "New Design Document",
        "category": "Brikstep"
      },
      {
        "command": "brikstep.open",
        "title": "Open Design Document",
        "category": "Brikstep"
      },
      {
        "command": "brikstep.save",
        "title": "Save Design Document",
        "category": "Brikstep"
      },
      {
        "command": "brikstep.exportMarkdown",
        "title": "Export as Markdown",
        "category": "Brikstep"
      },
      {
        "command": "brikstep.preset",
        "title": "Select Preset",
        "category": "Brikstep"
      }
    ],
    "configuration": {
      "title": "Brikstep",
      "properties": {
        "brikstep.ollamaHost": {
          "type": "string",
          "default": "http://localhost:11434",
          "description": "Address of the Ollama server used for local models. Can be another machine on your network."
        },
        "brikstep.operations": {
          "type": "object",
          "default": {},
          "description": "Which provider and model runs each AI operation. Edit it from the AI models section of the Brikstep sidebar."
        }
      }
    }
  },
  "devDependencies": {
    "typescript": "^5.4.0",
    "@types/node": "^20.0.0",
    "@types/vscode": "^1.90.0"
  },
  "scripts": {
    "build": "tsc -p ./",
    "test": "tsc -p ./ && node --test \"out/test/**/*.test.js\""
  }
}

=== END package.json ===

=== TYPESCRIPT ERRORS IN package.json ===
(none reported)
=== END ERRORS ===

Task for package.json:
Add one setting next to brikstep.ollamaHost in contributes.configuration.properties, keep everything else:
"brikstep.comfyuiHost": { "type": "string", "default": "http://127.0.0.1:8188", "description": "Address of the ComfyUI server used to generate images (concept art)." }
JSON cannot contain comments; add none.

Change only what the task asks, plus the comments required by the house rules. Return the complete file(s).
