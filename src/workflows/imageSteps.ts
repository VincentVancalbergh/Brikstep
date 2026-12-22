/**
 * Running a ComfyUI step (concept art, T-pose, 3D model, texturing, sound) with either the workflow built into
 * Brikstep or the user's own custom workflow, and the actions of the AI models tab that choose
 * between them.
 */

import * as vscode from 'vscode';
import { ComfyClient, starterWorkflow } from '../ai/comfyui';
import {
  ApiWorkflow, ComfyFileRef, fillWorkflow, pickResult, WorkflowValues, IMAGE_EXTENSIONS, MESH_EXTENSIONS, SOUND_EXTENSIONS,
} from '../ai/customWorkflow';
import { IMAGE_MODEL_KIND, IMAGE_OPERATION_LABELS, IMAGE_OPERATION_NAMES, IMAGE_STEP_IO, ImageOperationName } from '../ai/imageOperations';
import { ComfyError } from '../errors';
import { imageOperationSettings, saveImageWorkflow } from '../settings';
import { loadWorkflow, projectFolder, workflowPathToStore } from '../workflowFiles';

/** How a step will run: everything prepare() found out, so the bulk run does not check again. */
export interface PreparedStep {
  operation: ImageOperationName;
  /** The custom workflow, when one is chosen. */
  custom?: { workflow: ApiWorkflow; path: string };
  /** The model file of the built-in workflow. */
  model: string;
}

/**
 * Checks before a bulk run that the step can run: the custom workflow file is readable and has a
 * place for every input, or the built-in workflow's model is installed in ComfyUI.
 * @throws an error that explains what to change.
 */
export async function prepareStep(comfy: ComfyClient, operation: ImageOperationName): Promise<PreparedStep> {
  const setting = imageOperationSettings()[operation];
  if (setting.workflow) {
    return { operation, model: setting.model, custom: { workflow: await loadWorkflow(operation, setting.workflow), path: setting.workflow } };
  }
  const kind = IMAGE_MODEL_KIND[operation];
  if (!kind) {
    throw new ComfyError(`"${IMAGE_OPERATION_LABELS[operation]}" has no workflow built into Brikstep. Make one in ComfyUI, save it with Workflow > Export (API), and choose it in the AI models tab.`);
  }
  const installed = await comfy.listModels(kind.folder);
  if (!installed.includes(setting.model)) {
    throw new ComfyError(`The model "${setting.model}" for "${IMAGE_OPERATION_LABELS[operation]}" is not in ComfyUI's models/${kind.folder} folder. Choose another one in the AI models tab, or add the file to ComfyUI and restart it.`,
      `Installed in ${kind.folder}: ${installed.join(', ') || '(none)'}`);
  }
  return { operation, model: setting.model };
}

/** Runs one option of a step and returns the file it produced in ComfyUI (see runStepFiles). */
export async function runStep(...args: Parameters<typeof runStepFiles>): Promise<ComfyFileRef> {
  return (await runStepFiles(...args)).result;
}

/**
 * Runs one option of a step. Returns the file it produced in ComfyUI, and every file the workflow
 * saved, which can include extras such as the preview picture of a 3D model.
 * @param builtIn - Builds the built-in workflow for this run; not called when a custom workflow is used.
 */
export async function runStepFiles(comfy: ComfyClient, step: PreparedStep, values: WorkflowValues, seed: number,
  builtIn: (() => Record<string, unknown>) | undefined, timeoutMs?: number): Promise<{ result: ComfyFileRef; files: ComfyFileRef[] }> {
  let graph: Record<string, unknown>;
  if (step.custom) {
    graph = fillWorkflow(step.custom.workflow, values, seed);
  } else if (builtIn) {
    graph = builtIn();
  } else {
    throw new ComfyError(`"${IMAGE_OPERATION_LABELS[step.operation]}" has no built-in workflow.`);
  }
  const promptId = await comfy.queue(graph);
  const files = await comfy.waitForFiles(promptId, timeoutMs);
  const produces = IMAGE_STEP_IO[step.operation].produces;
  const expected = {
    mesh: { extensions: MESH_EXTENSIONS, missing: 'saved no 3D model. Add a Save GLB node at its end.' },
    sound: { extensions: SOUND_EXTENSIONS, missing: 'saved no sound. Add a Save Audio node at its end.' },
    image: { extensions: IMAGE_EXTENSIONS, missing: 'saved no image. Add a Save Image node at its end.' },
  }[produces];
  const result = pickResult(files, expected.extensions);
  if (!result) {
    const where = step.custom ? `The workflow ${step.custom.path}` : 'The workflow';
    throw new ComfyError(`${where} ${expected.missing}`,
      `Files it produced: ${files.map(f => f.filename).join(', ') || '(none)'}`);
  }
  return { result, files };
}

function checkOperation(operation: string): ImageOperationName {
  if (!IMAGE_OPERATION_NAMES.includes(operation as ImageOperationName)) { throw new Error(`Unknown image operation: ${operation}`); }
  return operation as ImageOperationName;
}

/** Lets the user pick an exported workflow file for a step; it is checked before it is used. */
export async function chooseImageWorkflow(operation: string): Promise<void> {
  const op = checkOperation(operation);
  const picked = await vscode.window.showOpenDialog({
    canSelectMany: false,
    defaultUri: projectFolder(),
    filters: { 'ComfyUI workflow (API format)': ['json'] },
    openLabel: 'Use this workflow',
    title: `Choose the ComfyUI workflow for "${IMAGE_OPERATION_LABELS[op]}" (saved with Workflow > Export (API))`,
  });
  if (!picked) { return; }
  const path = workflowPathToStore(picked[0]);
  await loadWorkflow(op, path);   // throws with an explanation when the file cannot be used
  await saveImageWorkflow(op, path);
  void vscode.window.showInformationMessage(`"${IMAGE_OPERATION_LABELS[op]}" now uses your workflow ${path}.`);
}

export async function useBuiltInWorkflow(operation: string): Promise<void> {
  await saveImageWorkflow(checkOperation(operation), undefined);
}

/**
 * Saves a step's built-in workflow, with Brikstep's markers in place, as a starting point: the user
 * drags it into ComfyUI, changes it, and saves it with Export (API).
 */
export async function saveStarterWorkflow(operation: string): Promise<void> {
  const op = checkOperation(operation);
  if (op === 'texture_model') {
    throw new Error('Texturing has no built-in workflow to start from. Start from a ComfyUI template instead (for example UltraTex in ComfyUI\'s template browser), and mark its inputs as the README describes.');
  }
  const folder = projectFolder();
  const target = await vscode.window.showSaveDialog({
    defaultUri: folder ? vscode.Uri.joinPath(folder, 'comfyui', `${{ generate_concept_art: 'concept-art', generate_tpose: 'tpose', generate_model: '3d-model', generate_sound: 'sound-effect' }[op]}.json`) : undefined,
    filters: { 'ComfyUI workflow (API format)': ['json'] },
    saveLabel: 'Save starting point',
    title: `Save the built-in "${IMAGE_OPERATION_LABELS[op]}" workflow as a starting point`,
  });
  if (!target) { return; }
  const workflow = starterWorkflow(op, imageOperationSettings()[op].model);
  await vscode.workspace.fs.writeFile(target, Buffer.from(JSON.stringify(workflow, null, 2) + '\n', 'utf8'));
  const choice = await vscode.window.showInformationMessage(
    `Saved ${workflowPathToStore(target)}. Drag it into ComfyUI to change it, then save it with Workflow > Export (API). Use it for "${IMAGE_OPERATION_LABELS[op]}" now?`,
    'Use it', 'Not now');
  if (choice === 'Use it') { await saveImageWorkflow(op, workflowPathToStore(target)); }
}
