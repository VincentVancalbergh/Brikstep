/**
 * Reads and writes Brikstep's VS Code settings (File > Preferences > Settings, search "Brikstep").
 * The settings themselves are declared in package.json under "contributes.configuration".
 */

import * as vscode from 'vscode';
import {
  OPERATION_NAMES, OPERATION_LABELS, PROVIDER_LABELS, OperationName, ProviderName, OperationSettings,
  withDefaults, listOllamaModels,
} from './ai/operations';
import {
  IMAGE_OPERATION_NAMES, IMAGE_OPERATION_LABELS, IMAGE_PROVIDER_LABELS, IMAGE_MODEL_KIND,
  ImageOperationName, ImageOperationSettings, imageWithDefaults,
} from './ai/imageOperations';
import { ComfyClient } from './ai/comfyui';
import { workflowProblem } from './workflowFiles';
import { isLocalHost } from './ai/comfyStart';
import { CLAUDE_MODEL_ALIASES, ClaudeModelInfo, checkClaudeModels } from './ai/claudeCode';
import type { AiState } from './shared/messages';

/** vscode.workspace.getConfiguration('brikstep') reads every setting whose name starts with "brikstep.". */
function config(): vscode.WorkspaceConfiguration {
  return vscode.workspace.getConfiguration('brikstep');
}

/** The Blender program set by the user, or '' to look in the usual places. */
export function blenderPath(): string {
  return (config().get<string>('blenderPath') ?? '').trim();
}

/** Remembers the Blender program for this computer (a "machine" setting, kept in the user settings). */
export async function saveBlenderPath(path: string): Promise<void> {
  await config().update('blenderPath', path, vscode.ConfigurationTarget.Global);
}

export function ollamaHost(): string {
  return config().get<string>('ollamaHost', 'http://localhost:11434');
}

export function comfyuiHost(): string {
  return config().get<string>('comfyuiHost', 'http://127.0.0.1:8188');
}

/** The folder ComfyUI is installed in, used by the Start ComfyUI button; empty when not set yet. */
export function comfyuiFolder(): string {
  return config().get<string>('comfyuiFolder', '').trim();
}

/** A custom command that starts ComfyUI, for installations Brikstep cannot work out by itself. */
export function comfyuiStartCommand(): string {
  return config().get<string>('comfyuiStartCommand', '').trim();
}

/**
 * Remembers the ComfyUI folder. It is a path on this computer, so it is saved in the user's own
 * settings, never in the project (where it would be wrong on anyone else's computer).
 */
export async function saveComfyuiFolder(folder: string): Promise<void> {
  await config().update('comfyuiFolder', folder, vscode.ConfigurationTarget.Global);
}

/** The provider and model chosen for every AI operation, with defaults for anything not set. */
export function operationSettings(): OperationSettings {
  return withDefaults(config().get('operations'));
}

/**
 * Saves the provider and model for one operation.
 *
 * When a folder is open, the choice is stored in that project's .vscode/settings.json
 * (ConfigurationTarget.Workspace), so it is kept with the game and tracked by Git. Without an open
 * folder there is no project to store it in, so it goes to the user's own settings
 * (ConfigurationTarget.Global). Reading needs no special case: VS Code lets project settings
 * override user settings automatically.
 */
export async function saveOperation(operation: string, provider: string, model: string): Promise<void> {
  if (!OPERATION_NAMES.includes(operation as OperationName) || !(provider in PROVIDER_LABELS)) {
    throw new Error(`Unknown operation or provider: ${operation}, ${provider}`);
  }
  const operations = operationSettings();
  operations[operation as OperationName] = { provider: provider as ProviderName, model };
  await config().update('operations', operations, settingsTarget());
}

/** The ComfyUI model chosen for every image operation, with defaults for anything not set. */
export function imageOperationSettings(): ImageOperationSettings {
  return imageWithDefaults(config().get('imageOperations'));
}

/** Saves the model for one image operation; the provider is always ComfyUI. Saved like saveOperation. */
export async function saveImageOperation(operation: string, model: string): Promise<void> {
  if (!IMAGE_OPERATION_NAMES.includes(operation as ImageOperationName)) {
    throw new Error(`Unknown image operation: ${operation}`);
  }
  const operations = imageOperationSettings();
  operations[operation as ImageOperationName] = { ...operations[operation as ImageOperationName], provider: 'comfyui', model: model.trim() };
  await config().update('imageOperations', imageWithDefaults(operations), settingsTarget());
}

/**
 * Sets the custom ComfyUI workflow of an image step (a stored path, see workflowFiles.ts), or goes
 * back to the built-in workflow when `workflow` is undefined. Saved like saveOperation.
 */
export async function saveImageWorkflow(operation: ImageOperationName, workflow: string | undefined): Promise<void> {
  const operations = imageOperationSettings();
  const setting = { ...operations[operation] };
  if (workflow) { setting.workflow = workflow; } else { delete setting.workflow; }
  operations[operation] = setting;
  await config().update('imageOperations', operations, settingsTarget());
}

/** Where AI model choices are saved: the open project if there is one, otherwise the user's settings. */
function settingsTarget(): vscode.ConfigurationTarget {
  return vscode.workspace.workspaceFolders?.length ? vscode.ConfigurationTarget.Workspace : vscode.ConfigurationTarget.Global;
}

/** A short description of where AI model choices are saved, for the AI models tab. */
export function settingsLocation(): string {
  return settingsTarget() === vscode.ConfigurationTarget.Workspace
    ? "Saved in this project's .vscode/settings.json, so it is kept with the game in Git."
    : 'No folder is open, so this is saved in your VS Code user settings.';
}

/**
 * Which Claude models the account may use, remembered until VS Code closes or Refresh models is
 * pressed, because finding out asks every model (see checkClaudeModels).
 */
let claudeModelCache: Promise<ClaudeModelInfo[]> | undefined;

/** Forgets what is known about installed and available models, so the next aiState asks again. */
export function forgetModelLists(): void {
  claudeModelCache = undefined;
}

/** The Claude models, checked only once an operation uses Claude Code. */
function claudeModels(operations: OperationSettings): Promise<ClaudeModelInfo[]> {
  if (!Object.values(operations).some(o => o.provider === 'claude-code')) {
    return Promise.resolve(claudeModelCache ? claudeModelCache : CLAUDE_MODEL_ALIASES.map(alias => ({ alias })));
  }
  claudeModelCache ??= checkClaudeModels();
  return claudeModelCache;
}

/**
 * Everything the AI models tab needs. Asks Ollama and ComfyUI which
 * models are installed (both at the same time, each giving up after 10 seconds).
 */
export async function aiState(): Promise<AiState> {
  const comfy = new ComfyClient(comfyuiHost());
  const operations = operationSettings();
  const [claude, ollamaModels, comfyReachable, ...imageModelLists] = await Promise.all([
    claudeModels(operations),
    listOllamaModels(ollamaHost()),
    comfy.isAvailable(),
    ...IMAGE_OPERATION_NAMES.map(op => IMAGE_MODEL_KIND[op] ? comfy.listModels(IMAGE_MODEL_KIND[op]!.folder) : Promise.resolve([])),
  ]);
  const images = imageOperationSettings();
  // Check every chosen custom workflow file, so a problem shows next to its step.
  const problems = await Promise.all(IMAGE_OPERATION_NAMES.map(op => images[op].workflow ? workflowProblem(op, images[op].workflow!) : Promise.resolve(undefined)));
  return {
    imageOperations: images,
    imageWorkflows: Object.fromEntries(IMAGE_OPERATION_NAMES.map((op, i) => [op, {
      path: images[op].workflow, problem: problems[i], builtIn: !!IMAGE_MODEL_KIND[op],
    }])),
    imageOperationLabels: IMAGE_OPERATION_LABELS,
    imageProviderLabels: IMAGE_PROVIDER_LABELS,
    imageModels: Object.fromEntries(IMAGE_OPERATION_NAMES.map((op, i) => [op, imageModelLists[i]])),
    imageModelHints: Object.fromEntries(IMAGE_OPERATION_NAMES.map(op => [op, IMAGE_MODEL_KIND[op] ? `${IMAGE_MODEL_KIND[op]!.kind} from ComfyUI's models/${IMAGE_MODEL_KIND[op]!.folder} folder` : ''])),
    comfyuiHost: comfyuiHost(),
    comfyReachable,
    comfyIsLocal: isLocalHost(comfyuiHost()),
    operations: operationSettings(),
    operationLabels: OPERATION_LABELS,
    providerLabels: PROVIDER_LABELS,
    ollamaModels,
    claudeModels: claude as ClaudeModelInfo[],
    ollamaHost: ollamaHost(),
    savedIn: settingsLocation(),
  };
}
