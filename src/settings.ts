/**
 * Reads and writes Brikstep's VS Code settings (File > Preferences > Settings, search "Brikstep").
 * The settings themselves are declared in package.json under "contributes.configuration".
 */

import * as vscode from 'vscode';
import {
  OPERATION_NAMES, OPERATION_LABELS, PROVIDER_LABELS, OperationName, ProviderName, OperationSettings,
  withDefaults, listOllamaModels,
} from './ai/operations';
import type { AiState } from './shared/messages';

/** vscode.workspace.getConfiguration('brikstep') reads every setting whose name starts with "brikstep.". */
function config(): vscode.WorkspaceConfiguration {
  return vscode.workspace.getConfiguration('brikstep');
}

export function ollamaHost(): string {
  return config().get<string>('ollamaHost', 'http://localhost:11434');
}

export function comfyuiHost(): string {
  return config().get<string>('comfyuiHost', 'http://127.0.0.1:8188');
}

/** The provider and model chosen for every AI operation, with defaults for anything not set. */
export function operationSettings(): OperationSettings {
  return withDefaults(config().get('operations'));
}

/**
 * Saves the provider and model for one operation. ConfigurationTarget.Global stores it in the
 * user's settings, so the choice applies to every project.
 */
export async function saveOperation(operation: string, provider: string, model: string): Promise<void> {
  if (!OPERATION_NAMES.includes(operation as OperationName) || !(provider in PROVIDER_LABELS)) {
    throw new Error(`Unknown operation or provider: ${operation}, ${provider}`);
  }
  const operations = operationSettings();
  operations[operation as OperationName] = { provider: provider as ProviderName, model };
  await config().update('operations', operations, vscode.ConfigurationTarget.Global);
}

/** Everything the AI models section of the Game Design tab needs. Asks Ollama which models are installed. */
export async function aiState(): Promise<AiState> {
  return {
    operations: operationSettings(),
    operationLabels: OPERATION_LABELS,
    providerLabels: PROVIDER_LABELS,
    ollamaModels: await listOllamaModels(ollamaHost()),
    ollamaHost: ollamaHost(),
  };
}
