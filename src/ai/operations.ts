// This file defines the operations that can be performed using different backends.
// It includes the implementation of the OllamaBackend and a placeholder for the HostedBackend.
// The operations and their settings are driven by user configuration in VS Code settings.
// Each operation can use a different model and location as specified in the README.
// A backend is a service that can generate responses based on a given prompt.
// The OllamaBackend communicates with Ollama's /api/generate endpoint to generate responses.
// The HostedBackend is a placeholder for other AI services like Claude Code, Codex, Copilot, and Gemini.

import { AiError } from '../errors';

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
  private contextTokens?: number;

  /**
   * Constructs a new OllamaBackend instance.
   * @param host - The URL of the Ollama server.
   * @param model - The model ID to use for generating responses.
   * @param contextTokens - Optional size of the model's working memory in tokens. Ollama's default is small;
   *   long inputs such as an imported design document need more, at the cost of more graphics memory.
   */
  constructor(host: string = 'http://localhost:11434', model: string = 'qwen2.5-coder:14b', contextTokens?: number) {
    this.host = host;
    this.model = model;
    this.contextTokens = contextTokens;
  }

  /**
   * Generates a response based on the given prompt.
   * @param prompt - The input prompt for the backend to generate a response.
   * @returns A promise that resolves to the generated response.
   */
  async generate(prompt: string): Promise<string> {
    const body: Record<string, unknown> = { model: this.model, prompt, stream: false };
    if (this.contextTokens) { body.options = { num_ctx: this.contextTokens }; }
    let response: Response;
    try {
      response = await fetch(this.host.replace(/\/$/, '') + '/api/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      });
    } catch {
      throw new AiError(`Ollama is not reachable at ${this.host}. Is it running?`);
    }

    if (!response.ok) {
      // Ollama explains problems such as an unknown model name in the response text.
      throw new AiError(`Ollama could not run the model "${this.model}". See the Brikstep output for details.`, await response.text());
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
    throw new AiError(PROVIDER_LABELS[this.provider] + ' is not supported yet. Choose Ollama for this operation in the AI model settings.');
  }
}

// Define operation names and labels
/**
 * Type representing the names of the operations.
 */
export type OperationName = 'draft_mechanics' | 'generate_level_description' | 'write_store_copy' | 'describe_entity' | 'import_design_document';

/**
 * Array of operation names.
 */
export const OPERATION_NAMES: OperationName[] = [
  'draft_mechanics',
  'generate_level_description',
  'write_store_copy',
  'describe_entity',
  'import_design_document',
];

/**
 * Record mapping operation names to their readable labels.
 */
export const OPERATION_LABELS: Record<OperationName, string> = {
  draft_mechanics: 'Draft mechanics',
  generate_level_description: 'Generate level description',
  write_store_copy: 'Write store copy',
  describe_entity: 'Describe entity (concept art prompts)',
  import_design_document: 'Import design document',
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
  import_design_document: { provider: 'ollama', model: 'qwen2.5-coder:14b' },
};

// Function to create a backend based on settings
/**
 * Creates a backend instance based on the given operation setting.
 * @param setting - The operation setting.
 * @param ollamaHost - The host URL for Ollama.
 * @returns A new backend instance.
 */
export function createBackend(setting: OperationSetting, ollamaHost: string, contextTokens?: number): Backend {
  if (setting.provider === 'ollama') {
    return new OllamaBackend(ollamaHost, setting.model, contextTokens);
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
  const result: OperationSettings = {} as OperationSettings;
  for (const name of OPERATION_NAMES) {
    result[name] = { ...DEFAULT_OPERATION_SETTINGS[name], ...(partial?.[name] ?? {}) };
  }
  return result;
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

/**
 * Unloads every model Ollama currently holds in memory, so ComfyUI gets the whole graphics card.
 * Ollama unloads a model when it receives a request for it with keep_alive set to 0.
 * Failing to reach Ollama is not an error here: then it holds no memory.
 * @returns The names of the models that were unloaded.
 */
export async function unloadOllamaModels(ollamaHost: string): Promise<string[]> {
  const host = ollamaHost.replace(/\/$/, '');
  try {
    const response = await fetch(host + '/api/ps');
    const data = (await response.json()) as { models?: { name: string }[] };
    const names = (data.models ?? []).map(m => m.name);
    for (const name of names) {
      await fetch(host + '/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: name, keep_alive: 0 }),
      });
    }
    return names;
  } catch {
    return [];
  }
}
