// This file defines the operations that can be performed using different backends.
// It includes the implementation of the OllamaBackend and a placeholder for the HostedBackend.
// The operations and their settings are driven by user configuration in VS Code settings.
// Each operation can use a different model and location as specified in the README.
// A backend is a service that can generate responses based on a given prompt.
// The OllamaBackend communicates with Ollama's /api/generate endpoint to generate responses.
// Claude Code runs through its "claude" command-line tool (see claudeCode.ts).
// The HostedBackend is a placeholder for the other AI services: Codex, Copilot and Gemini.

import { localFetch } from './localFetch';
import { AiError, CancelledError } from '../errors';
import { ClaudeCodeBackend, checkClaudeCode } from './claudeCode';

/** How long the quick "is Ollama there?" check may take before Brikstep gives up. */
export const OLLAMA_CHECK_TIMEOUT_MS = 10000;

/** Optional extras for Backend.generate. */
export interface GenerateOptions {
  /** Called again and again while the answer comes in, with all the text received so far. */
  onText?: (textSoFar: string) => void;
  /** Lets the caller stop the generation, for example when the user presses Cancel. */
  signal?: AbortSignal;
}

// Define the backends
/**
 * Interface for a backend that can generate responses based on a prompt.
 */
export interface Backend {
  /**
   * Generates a response based on the given prompt.
   * @param prompt - The input prompt for the backend to generate a response.
   * @param options - Optional progress callback and cancel signal.
   * @returns A promise that resolves to the generated response.
   */
  generate(prompt: string, options?: GenerateOptions): Promise<string>;
}

/**
 * Checks quickly that Ollama answers at `host` and has `model` installed, so a missing server or
 * model is reported within seconds instead of after a long wait. Asking for the list of installed
 * models normally takes well under a second; after OLLAMA_CHECK_TIMEOUT_MS the check gives up.
 * @throws AiError with a friendly explanation when Ollama is unreachable or the model is missing.
 */
export async function checkOllama(host: string, model: string): Promise<void> {
  const base = host.replace(/\/$/, '');
  let response: Response;
  try {
    // AbortSignal.timeout cancels the request automatically when the time is up.
    response = await localFetch(base + '/api/tags', { signal: AbortSignal.timeout(OLLAMA_CHECK_TIMEOUT_MS) });
  } catch (error) {
    const timedOut = error instanceof Error && error.name === 'TimeoutError';
    throw new AiError(timedOut
      ? `Ollama at ${host} did not answer within ${OLLAMA_CHECK_TIMEOUT_MS / 1000} seconds. Is it running, and is the address in the Brikstep settings right?`
      : `Ollama is not reachable at ${host}. Is it running?`, String((error as { cause?: unknown }).cause ?? error));
  }
  if (!response.ok) {
    throw new AiError(`Ollama at ${host} answered with an error (${response.status}).`, await response.text());
  }
  const data = (await response.json()) as { models?: { name: string }[] };
  const names = (data.models ?? []).map(m => m.name);
  // "qwen2.5-coder" means the same model as "qwen2.5-coder:latest".
  if (!names.some(name => name === model || name === `${model}:latest`)) {
    throw new AiError(`The model "${model}" is not installed in Ollama. Install it with "ollama pull ${model}", or choose another model in the AI model settings.`,
      `Installed models: ${names.join(', ') || '(none)'}`);
  }
}

/**
 * Backend implementation that communicates with Ollama's /api/generate endpoint.
 */
export class OllamaBackend implements Backend {
  private host: string;
  private model: string;
  private contextTokens?: number;
  /** Remembers a successful checkOllama, so a bulk run checks only once. */
  private checked = false;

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
   *
   * First a quick check (checkOllama) makes sure Ollama is there. Then the answer is requested as
   * a stream: Ollama sends it in small pieces while the model writes. That lets the caller show
   * progress, and it avoids the 5-minute limit Node's fetch has on waiting for the first reply,
   * which a long answer from a local model can easily exceed.
   * @param prompt - The input prompt for the backend to generate a response.
   * @param options - Optional progress callback and cancel signal.
   * @returns A promise that resolves to the generated response.
   */
  async generate(prompt: string, options: GenerateOptions = {}): Promise<string> {
    if (!this.checked) {
      await checkOllama(this.host, this.model);
      this.checked = true;
    }
    const body: Record<string, unknown> = { model: this.model, prompt, stream: true };
    if (this.contextTokens) { body.options = { num_ctx: this.contextTokens }; }
    let text = '';
    try {
      const response = await localFetch(this.host.replace(/\/$/, '') + '/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: options.signal,
      });
      if (!response.ok) {
        // Ollama explains problems such as an unknown model name in the response text.
        throw new AiError(`Ollama could not run the model "${this.model}". See the Brikstep output for details.`, await response.text());
      }
      // The stream is a series of lines, each a small JSON object: {"response": "next words", "done": false}.
      const reader = response.body!.getReader();
      const decoder = new TextDecoder();
      let pending = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) { break; }
        pending += decoder.decode(value, { stream: true });
        const lines = pending.split('\n');
        pending = lines.pop()!;   // the last piece may be an unfinished line; keep it for the next round
        for (const line of lines) {
          if (!line.trim()) { continue; }
          const part = JSON.parse(line) as { response?: string; error?: string };
          if (part.error) { throw new AiError(`Ollama stopped with an error while running "${this.model}".`, part.error); }
          text += part.response ?? '';
        }
        options.onText?.(text);
      }
    } catch (error) {
      if (error instanceof AiError) { throw error; }
      if (options.signal?.aborted) { throw new CancelledError(); }
      // The quick check passed, so Ollama was running: the connection broke or timed out later.
      const cause = (error as { cause?: { code?: string; message?: string } }).cause;
      throw new AiError(`The connection to Ollama was lost while "${this.model}" was answering. Is Ollama still running?`,
        `${cause?.code ?? ''} ${cause?.message ?? String(error)}`.trim());
    }
    return text;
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
  async generate(_prompt: string, _options?: GenerateOptions): Promise<string> {
    throw new AiError(PROVIDER_LABELS[this.provider] + ' is not supported yet. Choose Ollama for this operation in the AI model settings.');
  }
}

// Define operation names and labels
/**
 * Type representing the names of the operations.
 */
export type OperationName = 'draft_mechanics' | 'generate_level_description' | 'write_store_copy' | 'describe_entity' | 'describe_sound' | 'import_design_document';

/**
 * Array of operation names.
 */
export const OPERATION_NAMES: OperationName[] = [
  'draft_mechanics',
  'generate_level_description',
  'write_store_copy',
  'describe_entity',
  'describe_sound',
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
  describe_sound: 'Describe sound effect (sound prompts)',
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
  describe_sound: { provider: 'ollama', model: 'qwen2.5-coder:14b' },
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
  } else if (setting.provider === 'claude-code') {
    return new ClaudeCodeBackend(setting.model);
  } else {
    return new HostedBackend(setting.provider);
  }
}

/**
 * Checks quickly, before a long run, that the provider of an operation can be used: Ollama runs and
 * has the model, or the claude program can be started. Other providers are checked when they run.
 */
export async function checkProvider(setting: OperationSetting, ollamaHost: string): Promise<void> {
  if (setting.provider === 'ollama') { await checkOllama(ollamaHost, setting.model); }
  if (setting.provider === 'claude-code') { await checkClaudeCode(); }
}

/** How much text a provider can read and write at once, in tokens, for splitting long documents. */
export function contextTokensFor(provider: ProviderName, localDefault: number): number {
  // Claude's models read far more than a local model on one graphics card can.
  return provider === 'claude-code' ? 150000 : localDefault;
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
    const response = await localFetch(ollamaHost.replace(/\/$/, '') + '/api/tags', { signal: AbortSignal.timeout(OLLAMA_CHECK_TIMEOUT_MS) });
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
    const response = await localFetch(host + '/api/ps', { signal: AbortSignal.timeout(OLLAMA_CHECK_TIMEOUT_MS) });
    const data = (await response.json()) as { models?: { name: string }[] };
    const names = (data.models ?? []).map(m => m.name);
    for (const name of names) {
      await localFetch(host + '/api/generate', {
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
