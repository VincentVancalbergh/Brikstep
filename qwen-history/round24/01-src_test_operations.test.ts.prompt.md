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
src/ui/panelHtml.ts:
  export function panelHtml(nonce: string): string
=== END API SUMMARY ===

=== CONTEXT src/ai/operations.ts ===
// This file defines the operations that can be performed using different backends.
// It includes the implementation of the OllamaBackend and a placeholder for the HostedBackend.
// The operations and their settings are driven by user configuration in VS Code settings.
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
    const response = await fetch(this.host.replace(/\/$/, '') + '/api/generate', {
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
  private provider: ProviderName;

  /**
   * Constructs a new HostedBackend instance.
   * @param provider - The name of the hosted provider.
   */
  constructor(provider: ProviderName) {
    this.provider = provider;
  }

  /**
   * Generates a response based on the given prompt.
   * @param _prompt - The input prompt for the backend to generate a response.
   * @returns A promise that resolves to the generated response.
   * @throws An error indicating that the method is not implemented.
   */
  async generate(_prompt: string): Promise<string> {
    throw new Error(PROVIDER_LABELS[this.provider] + ' is not supported yet');
  }
}

// Define operation names and labels
/**
 * Type representing the names of the operations.
 */
export type OperationName = 'draft_mechanics' | 'generate_level_description' | 'write_store_copy' | 'describe_entity';

/**
 * Array of operation names.
 */
export const OPERATION_NAMES: OperationName[] = [
  'draft_mechanics',
  'generate_level_description',
  'write_store_copy',
  'describe_entity',
];

/**
 * Record mapping operation names to their readable labels.
 */
export const OPERATION_LABELS: Record<OperationName, string> = {
  draft_mechanics: 'Draft mechanics',
  generate_level_description: 'Generate level description',
  write_store_copy: 'Write store copy',
  describe_entity: 'Describe entity',
};

// Define provider names and labels
/**
 * Type representing the names of the providers.
 */
export type ProviderName = 'ollama' | 'ollama-cloud' | 'claude-code' | 'codex' | 'copilot' | 'gemini';

/**
 * Record mapping provider names to their readable labels.
 */
export const PROVIDER_LABELS: Record<ProviderName, string> = {
  ollama: 'Ollama (local)',
  'ollama-cloud': 'Ollama Cloud',
  'claude-code': 'Claude Code',
  codex: 'Codex',
  copilot: 'Copilot',
  gemini: 'Gemini',
};

// Define operation settings
/**
 * Interface representing the settings for an operation.
 */
export interface OperationSetting {
  provider: ProviderName;
  model: string;
}

/**
 * Type representing the settings for all operations.
 */
export type OperationSettings = Record<OperationName, OperationSetting>;

/**
 * Default operation settings.
 */
export const DEFAULT_OPERATION_SETTINGS: OperationSettings = {
  draft_mechanics: { provider: 'ollama', model: 'qwen2.5-coder:14b' },
  generate_level_description: { provider: 'ollama', model: 'qwen2.5-coder:14b' },
  write_store_copy: { provider: 'ollama', model: 'qwen2.5-coder:14b' },
  describe_entity: { provider: 'ollama', model: 'qwen2.5-coder:14b' },
};

// Function to create a backend based on settings
/**
 * Creates a backend instance based on the given operation setting.
 * @param setting - The operation setting.
 * @param ollamaHost - The host URL for Ollama.
 * @returns A new backend instance.
 */
export function createBackend(setting: OperationSetting, ollamaHost: string): Backend {
  if (setting.provider === 'ollama') {
    return new OllamaBackend(ollamaHost, setting.model);
  } else {
    return new HostedBackend(setting.provider);
  }
}

// Function to fill missing settings with defaults
/**
 * Fills any missing operation or field in the user settings with the default settings.
 * @param partial - The partial user settings.
 * @returns The complete operation settings.
 */
export function withDefaults(partial: Partial<Record<string, Partial<OperationSetting>>> | undefined): OperationSettings {
  return {
    ...DEFAULT_OPERATION_SETTINGS,
    ...partial,
  };
}

// Function to list Ollama models
/**
 * Lists the available models from the Ollama server.
 * @param ollamaHost - The host URL for Ollama.
 * @returns A promise that resolves to an array of model names.
 */
export async function listOllamaModels(ollamaHost: string): Promise<string[]> {
  try {
    const response = await fetch(ollamaHost.replace(/\/$/, '') + '/api/tags');
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }
    const data = (await response.json()) as { models: { name: string }[] };
    return data.models.map(model => model.name);
  } catch {
    return [];
  }
}

=== END src/ai/operations.ts ===

=== CURRENT src/test/operations.test.ts ===
// This file contains tests for the operations module in the Brikstep VS Code extension.
// It verifies the correctness of various functions and classes defined in src/ai/operations.ts.

import { describe, it, beforeEach, afterEach } from "node:test";
import * as assert from "node:assert/strict";
import { 
  DEFAULT_OPERATION_SETTINGS, 
  OPERATION_NAMES, 
  withDefaults, 
  createBackend, 
  OllamaBackend, 
  HostedBackend, 
  listOllamaModels 
} from "../ai/operations";

describe('Operations Module Tests', () => {
  it('DEFAULT_OPERATION_SETTINGS has an entry for every name in OPERATION_NAMES', () => {
    // Protects that all operation names have corresponding settings in DEFAULT_OPERATION_SETTINGS
    for (const name of OPERATION_NAMES) {
      assert.ok(DEFAULT_OPERATION_SETTINGS[name], `Missing setting for operation: ${name}`);
    }
  });

  it('withDefaults(undefined) deep-equals DEFAULT_OPERATION_SETTINGS; withDefaults({ draft_mechanics: { model: \'llama3\' } }) keeps provider \'ollama\' and uses model \'llama3\' for draft_mechanics while the others stay default', () => {
    // Protects that withDefaults correctly applies default settings
    assert.deepStrictEqual(withDefaults(undefined), DEFAULT_OPERATION_SETTINGS);
    const customSettings = withDefaults({ draft_mechanics: { model: 'llama3' } });
    assert.strictEqual(customSettings.draft_mechanics.model, 'llama3');
    assert.strictEqual(customSettings.draft_mechanics.provider, 'ollama');
    for (const name of OPERATION_NAMES) {
      if (name !== 'draft_mechanics') {
        assert.deepStrictEqual(customSettings[name], DEFAULT_OPERATION_SETTINGS[name]);
      }
    }
  });

  it('createBackend({ provider: \'ollama\', model: \'m\' }, \'http://h:1\') returns an OllamaBackend; createBackend({ provider: \'gemini\', model: \'x\' }, \'http://h:1\') returns a HostedBackend whose generate rejects with /not supported yet/', async () => {
    // Protects that createBackend returns the correct backend instance based on the provider
    assert.instanceOf(createBackend({ provider: 'ollama', model: 'm' }, 'http://h:1'), OllamaBackend);
    const hostedBackend = createBackend({ provider: 'gemini', model: 'x' }, 'http://h:1');
    assert.instanceOf(hostedBackend, HostedBackend);
    await assert.rejects(hostedBackend.generate('test'), /not supported yet/);
  });

  it('OllamaBackend.generate calls the right endpoint', async () => {
    // Protects that OllamaBackend.generate calls the correct API endpoint with the right parameters
    let recordedUrl: string | null = null;
    let recordedInit: RequestInit | null = null;
    const stubFetch = (url: string, init: RequestInit) => {
      recordedUrl = url;
      recordedInit = init;
      return Promise.resolve({
        ok: true,
        json: async () => ({ response: 'hello' })
      });
    };

    globalThis.fetch = stubFetch as unknown as typeof fetch;
    try {
      const backend = new OllamaBackend('http://h:1/', 'm');
      const result = await backend.generate('hi');
      assert.strictEqual(recordedUrl, 'http://h:1/api/generate');
      assert.deepStrictEqual(JSON.parse((recordedInit as RequestInit).body as string), { model: 'm', prompt: 'hi', stream: false });
      assert.strictEqual(result, 'hello');
    } finally {
      globalThis.fetch = fetch;
    }
  });

  it('listOllamaModels returns the names from a stubbed { models: [{ name: \'a\' }, { name: \'b\' }] } response, and returns [] when the stubbed fetch rejects', async () => {
    // Protects that listOllamaModels correctly handles successful and failed fetch responses
    const stubFetchSuccess = () => Promise.resolve({
      ok: true,
      json: async () => ({ models: [{ name: 'a' }, { name: 'b' }] })
    });
    const stubFetchFail = () => Promise.reject(new Error('Fetch failed'));

    globalThis.fetch = stubFetchSuccess as unknown as typeof fetch;
    try {
      const models = await listOllamaModels('http://h:1');
      assert.deepStrictEqual(models, ['a', 'b']);
    } finally {
      globalThis.fetch = fetch;
    }

    globalThis.fetch = stubFetchFail as unknown as typeof fetch;
    try {
      const models = await listOllamaModels('http://h:1');
      assert.deepStrictEqual(models, []);
    } finally {
      globalThis.fetch = fetch;
    }
  });
});

=== END src/test/operations.test.ts ===

=== TYPESCRIPT ERRORS IN src/test/operations.test.ts ===
src/test/operations.test.ts(39,12): error TS2339: Property 'instanceOf' does not exist on type '{ default: Omit<typeof assert, "equal" | "notEqual" | "deepEqual" | "notDeepEqual" | "ok" | "strictEqual" | "deepStrictEqual" | "ifError" | "strict" | "AssertionError"> & { ...; }; ... 19 more ...; AssertionError: typeof AssertionError; }'.
src/test/operations.test.ts(41,12): error TS2339: Property 'instanceOf' does not exist on type '{ default: Omit<typeof assert, "equal" | "notEqual" | "deepEqual" | "notDeepEqual" | "ok" | "strictEqual" | "deepStrictEqual" | "ifError" | "strict" | "AssertionError"> & { ...; }; ... 19 more ...; AssertionError: typeof AssertionError; }'.
src/test/operations.test.ts(63,42): error TS2352: Conversion of type 'null' to type 'RequestInit' may be a mistake because neither type sufficiently overlaps with the other. If this was intentional, convert the expression to 'unknown' first.
=== END ERRORS ===

Task for src/test/operations.test.ts:
Three compile fixes, keep everything else and the comments:
1. node:assert/strict has no assert.instanceOf. Lines 39 and 41: use `assert.ok(x instanceof OllamaBackend)` and `assert.ok(hostedBackend instanceof HostedBackend)`.
2. Line 63: `recordedInit` is declared so TypeScript thinks it can only be null. Declare it as `let recordedInit: RequestInit | undefined;` (and the recorded url as `let recordedUrl: string | undefined;` if it has the same problem), assign it inside the fetch stub, and read the body with `JSON.parse(String(recordedInit?.body))`.

Change only what the task asks, plus the comments required by the house rules. Return the complete file(s).
