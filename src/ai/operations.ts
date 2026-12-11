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
