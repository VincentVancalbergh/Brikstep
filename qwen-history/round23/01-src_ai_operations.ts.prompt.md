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
src/ai/operations.ts:
  export interface Backend
  export class OllamaBackend implements Backend
  export class HostedBackend implements Backend
  export interface OperationRegistry
  export const operationRegistry: OperationRegistry =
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
src/ui/panelHtml.ts:
  export function panelHtml(nonce: string): string
=== END API SUMMARY ===



=== CURRENT src/ai/operations.ts ===
// This file defines the operations that can be performed using different backends.
// It includes the implementation of the OllamaBackend and a placeholder for the HostedBackend.
// The operation registry maps operation names to their respective backends and model IDs.
// Each operation can use a different model and location as specified in the README.
// A backend is a service that can generate responses based on a given prompt.
// The OllamaBackend communicates with Ollama's /api/generate endpoint to generate responses.
// The HostedBackend is a placeholder for other AI services like Claude Code, Codex, Copilot, and Gemini.

// Define the backends
/**
 * Interface for a backend that can generate responses based on a prompt.
 */
export interface Backend {
  /**
   * Generates a response based on the given prompt.
   * @param prompt - The input prompt for the backend to generate a response.
   * @returns A promise that resolves to the generated response.
   */
  generate(prompt: string): Promise<string>;
}

/**
 * Backend implementation that communicates with Ollama's /api/generate endpoint.
 */
export class OllamaBackend implements Backend {
  private host: string;
  private model: string;

  /**
   * Constructs a new OllamaBackend instance.
   * @param host - The URL of the Ollama server.
   * @param model - The model ID to use for generating responses.
   */
  constructor(host: string = 'http://localhost:11434', model: string = 'qwen2.5-coder:14b') {
    this.host = host;
    this.model = model;
  }

  /**
   * Generates a response based on the given prompt.
   * @param prompt - The input prompt for the backend to generate a response.
   * @returns A promise that resolves to the generated response.
   */
  async generate(prompt: string): Promise<string> {
    const response = await fetch(this.host, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ model: this.model, prompt, stream: false }),
    });

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const data = (await response.json()) as { response: string };
    return data.response;
  }
}

/**
 * Placeholder backend for other AI services like Claude Code, Codex, Copilot, and Gemini.
 */
export class HostedBackend implements Backend {
  /**
   * Generates a response based on the given prompt.
   * @param _prompt - The input prompt for the backend to generate a response.
   * @returns A promise that resolves to the generated response.
   * @throws An error indicating that the method is not implemented.
   */
  async generate(_prompt: string): Promise<string> {
    throw new Error('not implemented');
  }
}

// Define the OperationRegistry
/**
 * Registry that maps operation names to their respective backends and model IDs.
 */
export interface OperationRegistry {
  [operation: string]: {
    backend: Backend;
    modelId: string;
  };
}

const defaultBackend = new OllamaBackend();
const defaultModelId = 'qwen2.5-coder:14b';

/**
 * The operation registry with predefined operations and their corresponding backends and model IDs.
 */
export const operationRegistry: OperationRegistry = {
  draft_mechanics: {
    backend: new OllamaBackend('http://localhost:11434', 'qwen2.5-coder:14b'),
    modelId: defaultModelId,
  },
  generate_level_description: {
    backend: new OllamaBackend('http://localhost:11434', 'qwen2.5-coder:14b'),
    modelId: defaultModelId,
  },
  write_store_copy: {
    backend: new OllamaBackend('http://localhost:11434', 'qwen2.5-coder:14b'),
    modelId: defaultModelId,
  },
  describe_entity: {
    backend: new OllamaBackend('http://localhost:11434', 'qwen2.5-coder:14b'),
    modelId: defaultModelId,
  },
};

=== END src/ai/operations.ts ===

=== TYPESCRIPT ERRORS IN src/ai/operations.ts ===
(none reported)
=== END ERRORS ===

Task for src/ai/operations.ts:
Replace the hard-coded registry with settings-driven backends (the README: for each operation the user chooses which model runs it and where). The old OperationRegistry and operationRegistry are unused and should be removed. Keep the Backend interface, OllamaBackend and HostedBackend.
1. Fix OllamaBackend.generate: it must POST to `this.host.replace(/\/$/, '') + '/api/generate'`, not to the bare host.
2. Add `export type OperationName = 'draft_mechanics' | 'generate_level_description' | 'write_store_copy' | 'describe_entity';` and `export const OPERATION_NAMES: OperationName[]` listing them, and `export const OPERATION_LABELS: Record<OperationName, string>` with readable labels (Draft mechanics, Generate level description, Write store copy, Describe entity).
3. Add `export type ProviderName = 'ollama' | 'ollama-cloud' | 'claude-code' | 'codex' | 'copilot' | 'gemini';` and `export const PROVIDER_LABELS: Record<ProviderName, string>` (Ollama (local), Ollama Cloud, Claude Code, Codex, Copilot, Gemini), matching the README's local and hosted lists.
4. `export interface OperationSetting { provider: ProviderName; model: string; }` and `export type OperationSettings = Record<OperationName, OperationSetting>;` and `export const DEFAULT_OPERATION_SETTINGS: OperationSettings` with every operation set to { provider: 'ollama', model: 'qwen2.5-coder:14b' }.
5. `export function createBackend(setting: OperationSetting, ollamaHost: string): Backend` returns new OllamaBackend(ollamaHost, setting.model) for 'ollama', and new HostedBackend(setting.provider) otherwise. Give HostedBackend a constructor taking the provider name, and make its generate throw Error(PROVIDER_LABELS[provider] + ' is not supported yet').
6. `export function withDefaults(partial: Partial<Record<string, Partial<OperationSetting>>> | undefined): OperationSettings` fills any missing operation or field from DEFAULT_OPERATION_SETTINGS (so a half-filled user setting still works).
7. `export async function listOllamaModels(ollamaHost: string): Promise<string[]>` does GET host + '/api/tags' and returns the `name` of each entry in the `models` array; it returns [] when Ollama is not reachable (catch the error) so the UI still works offline.
Comments: update the file header to explain operations, providers, where the settings live (VS Code settings, see package.json), and that hosted providers are placeholders for now.

Change only what the task asks, plus the comments required by the house rules. Return the complete file(s).
