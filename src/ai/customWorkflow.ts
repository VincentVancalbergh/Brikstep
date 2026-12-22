/**
 * Custom ComfyUI workflows: a step's workflow made by the user in ComfyUI instead of the one built
 * into Brikstep.
 *
 * The user builds and tests a workflow in ComfyUI and saves it with "Export (API)" (in ComfyUI's
 * Workflow menu). That file describes every node and its settings. Before each run Brikstep fills in
 * the step's inputs, found in one of two ways:
 *
 *   - Markers in text: write {{prompt}} in a prompt box; Brikstep puts the entity's prompt there.
 *   - Node titles: rename a node (right-click > Title) to one of these, and Brikstep fills it:
 *       "Brikstep prompt"  a text node: its text
 *       "Brikstep image"   a Load Image node: the input picture (uploaded to ComfyUI first)
 *       "Brikstep mesh"    a Load 3D node: the 3D model (uploaded to ComfyUI first)
 *       "Brikstep crop"    an Image Crop node: the rectangle drawn around the figure
 *       "Brikstep seconds" a node with the length of a sound, such as Empty Latent Audio
 *
 * Every "seed" or "noise_seed" setting gets a new random number, so each run gives a new option.
 * Brikstep collects what the workflow's save nodes (Save Image, Save GLB, Save Audio) write.
 *
 * This file does not import VS Code, so it is unit tested.
 */

import { ComfyError } from '../errors';

/** One node of a workflow in ComfyUI's API format. */
export interface ApiNode {
  class_type: string;
  inputs: Record<string, unknown>;
  _meta?: { title?: string };
}

export type ApiWorkflow = Record<string, ApiNode>;

/** The values Brikstep can put into a workflow. */
export type WorkflowInput = 'prompt' | 'image' | 'mesh' | 'crop' | 'seconds';

/** What the user writes in a node's title to mark it, per input. */
export const INPUT_TITLES: Record<WorkflowInput, string> = {
  prompt: 'Brikstep prompt',
  image: 'Brikstep image',
  mesh: 'Brikstep mesh',
  crop: 'Brikstep crop',
  seconds: 'Brikstep seconds',
};

/** For a titled node: which of its settings receives the value, tried in this order. */
const TITLED_INPUT_NAMES: Record<'prompt' | 'image' | 'mesh', string[]> = {
  prompt: ['text', 'prompt', 'value', 'string', 'text_g'],
  image: ['image'],
  mesh: ['model_file', 'mesh', 'file', 'path'],
};

export interface Crop { x: number; y: number; width: number; height: number }

/** The values for one run. */
export interface WorkflowValues {
  prompt?: string;
  /** The name ComfyUI gave the uploaded picture, as uploadFile returned it. */
  image?: string;
  /** The name ComfyUI gave the uploaded 3D model, such as "3d/brikstep-hero.glb". */
  mesh?: string;
  crop?: Crop;
  /** How long a sound should last. */
  seconds?: number;
}

/**
 * Reads an exported workflow file.
 * @throws ComfyError explaining what is wrong, for example a file saved with the normal Save instead of Export (API).
 */
export function readApiWorkflow(text: string, fileName: string): ApiWorkflow {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new ComfyError(`${fileName} is not a ComfyUI workflow file (it is not valid JSON).`, String(error));
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new ComfyError(`${fileName} is not a ComfyUI workflow file.`);
  }
  const object = data as Record<string, unknown>;
  // The normal Save writes the screen layout: a list of "nodes" and "links". Brikstep needs the API format.
  if (Array.isArray(object.nodes) && Array.isArray(object.links)) {
    throw new ComfyError(`${fileName} was saved with ComfyUI's normal Save. Open it in ComfyUI and save it again with Workflow > Export (API).`);
  }
  // Some tools wrap the workflow as { "prompt": { ...nodes } }.
  const graph = (object.prompt && typeof object.prompt === 'object' && !Array.isArray(object.prompt) ? object.prompt : object) as Record<string, unknown>;
  const nodes = Object.entries(graph);
  if (nodes.length === 0 || !nodes.every(([, node]) => isApiNode(node))) {
    throw new ComfyError(`${fileName} is not a ComfyUI workflow in API format. Save it in ComfyUI with Workflow > Export (API).`);
  }
  return graph as ApiWorkflow;
}

function isApiNode(node: unknown): node is ApiNode {
  return !!node && typeof node === 'object' && typeof (node as ApiNode).class_type === 'string'
    && !!(node as ApiNode).inputs && typeof (node as ApiNode).inputs === 'object';
}

/** The node's title as the user set it in ComfyUI, compared without case or extra spaces. */
function titleOf(node: ApiNode): string {
  return (node._meta?.title ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
}

/** Which inputs a workflow has a place for, by marker or by node title. */
export function findInputs(workflow: ApiWorkflow): Set<WorkflowInput> {
  const found = new Set<WorkflowInput>();
  for (const node of Object.values(workflow)) {
    for (const input of Object.keys(INPUT_TITLES) as WorkflowInput[]) {
      if (titleOf(node) === INPUT_TITLES[input].toLowerCase()) { found.add(input); }
    }
    for (const value of Object.values(node.inputs)) {
      if (typeof value !== 'string') { continue; }
      for (const input of ['prompt', 'image', 'mesh'] as const) {
        if (value.includes(`{{${input}}}`)) { found.add(input); }
      }
    }
  }
  return found;
}

/** Explains how to give a workflow a place for an input, for the error shown when one is missing. */
export function howToMark(input: WorkflowInput): string {
  switch (input) {
    case 'prompt': return 'write {{prompt}} in the prompt text, or title the prompt node "Brikstep prompt"';
    case 'image': return 'title the Load Image node that reads the input picture "Brikstep image"';
    case 'mesh': return 'title the Load 3D node that reads the model "Brikstep mesh"';
    case 'crop': return 'title an Image Crop node "Brikstep crop"';
    case 'seconds': return 'title the node that sets the length of the sound "Brikstep seconds"';
  }
}

/**
 * Checks that a workflow has a place for every input a step needs.
 * @throws ComfyError naming what is missing and how to add it.
 */
export function checkInputs(workflow: ApiWorkflow, needed: WorkflowInput[], fileName: string): void {
  const found = findInputs(workflow);
  const missing = needed.filter(input => !found.has(input));
  if (missing.length > 0) {
    throw new ComfyError(`${fileName} has no place for the ${missing.join(' and ')}. In ComfyUI, ${missing.map(howToMark).join('; and ')}, then export it again with Workflow > Export (API).`);
  }
}

/**
 * Makes a copy of the workflow with this run's values filled in and new random seeds.
 * The original is not changed, so one workflow file can be used for many runs.
 */
export function fillWorkflow(workflow: ApiWorkflow, values: WorkflowValues, seed: number): ApiWorkflow {
  const filled = structuredClone(workflow);
  let seedCount = 0;
  for (const [id, node] of Object.entries(filled)) {
    const title = titleOf(node);
    // Markers inside text settings.
    for (const [name, value] of Object.entries(node.inputs)) {
      if (typeof value === 'string') {
        node.inputs[name] = value
          .replace(/\{\{prompt\}\}/g, values.prompt ?? '')
          .replace(/\{\{image\}\}/g, values.image ?? '')
          .replace(/\{\{mesh\}\}/g, values.mesh ?? '');
      }
      // A different seed for every seed setting, so two samplers do not repeat each other.
      if ((name === 'seed' || name === 'noise_seed') && typeof value === 'number') {
        node.inputs[name] = (seed + seedCount++) % 2147483647;
      }
    }
    // Nodes marked by their title.
    for (const input of ['prompt', 'image', 'mesh'] as const) {
      if (title !== INPUT_TITLES[input].toLowerCase() || values[input] === undefined) { continue; }
      const name = TITLED_INPUT_NAMES[input].find(n => n in node.inputs && !Array.isArray(node.inputs[n]));
      if (!name) {
        throw new ComfyError(`The node "${node._meta?.title}" (${node.class_type}, node ${id}) has no setting Brikstep can put the ${input} in. Use a ${input === 'prompt' ? 'text' : input === 'image' ? 'Load Image' : 'Load 3D'} node for it.`);
      }
      node.inputs[name] = values[input];
    }
    if (title === INPUT_TITLES.crop.toLowerCase() && values.crop) {
      for (const key of ['x', 'y', 'width', 'height'] as const) {
        if (key in node.inputs) { node.inputs[key] = Math.round(values.crop[key]); }
      }
    }
    if (title === INPUT_TITLES.seconds.toLowerCase() && values.seconds !== undefined) {
      const name = ['seconds', 'duration', 'value'].find(n => typeof node.inputs[n] === 'number');
      if (!name) { throw new ComfyError(`The node "${node._meta?.title}" (${node.class_type}, node ${id}) has no setting for a number of seconds. Use an Empty Latent Audio node for it.`); }
      // Some nodes only take whole numbers; rounding up never makes the sound too short.
      node.inputs[name] = node.class_type.startsWith('PrimitiveInt') ? Math.ceil(values.seconds) : values.seconds;
    }
  }
  return filled;
}

/** A file a workflow produced, as listed in ComfyUI's history. */
export interface ComfyFileRef {
  filename: string;
  subfolder: string;
  /** "output" for files written by save nodes, "temp" for previews. */
  type: string;
}

export const IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp'];
export const MESH_EXTENSIONS = ['.glb', '.gltf', '.obj', '.fbx', '.stl', '.ply'];
export const SOUND_EXTENSIONS = ['.flac', '.wav', '.mp3', '.ogg', '.opus'];

/**
 * Picks the result of a run from everything its nodes produced: the first saved file with one of
 * the wanted extensions. Saved files ("output") are preferred over previews ("temp").
 */
export function pickResult(files: ComfyFileRef[], extensions: string[]): ComfyFileRef | undefined {
  const wanted = files.filter(f => extensions.some(ext => f.filename.toLowerCase().endsWith(ext)));
  return wanted.find(f => f.type === 'output') ?? wanted[0];
}

/** Gathers every file listed in a history entry's outputs, whatever kind of node wrote it. */
export function filesInOutputs(outputs: Record<string, Record<string, unknown>> | undefined): ComfyFileRef[] {
  const files: ComfyFileRef[] = [];
  for (const output of Object.values(outputs ?? {})) {
    // Save Image lists its files under "images", Save GLB under "3d", Save Audio under "audio"; other nodes use other names.
    for (const list of Object.values(output)) {
      if (!Array.isArray(list)) { continue; }
      for (const item of list) {
        if (item && typeof item === 'object' && typeof (item as ComfyFileRef).filename === 'string') {
          const ref = item as ComfyFileRef;
          files.push({ filename: ref.filename, subfolder: ref.subfolder ?? '', type: ref.type ?? 'output' });
        }
      }
    }
  }
  return files;
}
