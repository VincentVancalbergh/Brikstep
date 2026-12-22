/**
 * The image operations: pipeline steps that create images, 3D models or sounds, and which model runs each one.
 *
 * Text operations (ai/operations.ts) run in Ollama or a hosted provider. Image operations run in
 * ComfyUI only: Ollama works with text models, so it is not offered here. Each operation uses one
 * main model file from one of ComfyUI's model folders; the choices are stored in the
 * "brikstep.imageOperations" setting.
 *
 * This file does not import VS Code, so it is unit tested.
 */

import type { WorkflowInput } from './customWorkflow';

/** The steps that run in ComfyUI. */
export type ImageOperationName = 'generate_concept_art' | 'generate_tpose' | 'generate_model' | 'texture_model' | 'generate_sound';

export const IMAGE_OPERATION_NAMES: ImageOperationName[] = ['generate_concept_art', 'generate_tpose', 'generate_model', 'texture_model', 'generate_sound'];

export const IMAGE_OPERATION_LABELS: Record<ImageOperationName, string> = {
  generate_concept_art: 'Concept art (prompt to image)',
  generate_tpose: 'T-pose (image editing)',
  generate_model: '3D model (T-pose to 3D)',
  texture_model: 'Texturing (3D model + reference image)',
  generate_sound: 'Sound effect (prompt to sound)',
};

/**
 * What each step gives a custom workflow, and what it expects back. The crop is optional for the
 * T-pose: without a "Brikstep crop" node the whole concept image is used.
 */
export const IMAGE_STEP_IO: Record<ImageOperationName, { needs: WorkflowInput[]; optional: WorkflowInput[]; produces: 'image' | 'mesh' | 'sound' }> = {
  generate_concept_art: { needs: ['prompt'], optional: [], produces: 'image' },
  generate_tpose: { needs: ['image'], optional: ['crop', 'prompt'], produces: 'image' },
  generate_model: { needs: ['image'], optional: ['prompt'], produces: 'mesh' },
  texture_model: { needs: ['mesh', 'image'], optional: ['prompt'], produces: 'mesh' },
  generate_sound: { needs: ['prompt'], optional: ['seconds'], produces: 'sound' },
};

/** Where image operations can run. Only ComfyUI for now; hosted image services may be added later. */
export type ImageProviderName = 'comfyui';

export const IMAGE_PROVIDER_LABELS: Record<ImageProviderName, string> = {
  comfyui: 'ComfyUI',
};

/**
 * For the steps that have a workflow built into Brikstep: the ComfyUI model folder its model comes
 * from, and what kind of model it is built for (other kinds need a custom workflow).
 * Texturing has no built-in workflow: it always uses one the user made in ComfyUI.
 */
export const IMAGE_MODEL_KIND: Partial<Record<ImageOperationName, { folder: string; kind: string }>> = {
  generate_concept_art: { folder: 'checkpoints', kind: 'a FLUX schnell checkpoint' },
  generate_tpose: { folder: 'diffusion_models', kind: 'a Qwen-Image-Edit model' },
  generate_model: { folder: 'diffusion_models', kind: 'a Trellis.2 model' },
  generate_sound: { folder: 'checkpoints', kind: 'a Stable Audio 3 checkpoint' },
};

export interface ImageOperationSetting {
  provider: ImageProviderName;
  /** The model file of the built-in workflow. */
  model: string;
  /**
   * A custom workflow exported from ComfyUI with Export (API), used instead of the built-in one:
   * a path relative to the project folder (or a full path). Empty or missing: the built-in workflow.
   */
  workflow?: string;
}

export type ImageOperationSettings = Record<ImageOperationName, ImageOperationSetting>;

/** The models Brikstep was tested with (see the README's concept art pipeline). */
export const DEFAULT_IMAGE_OPERATION_SETTINGS: ImageOperationSettings = {
  generate_concept_art: { provider: 'comfyui', model: 'flux1-schnell-fp8.safetensors' },
  generate_tpose: { provider: 'comfyui', model: 'qwen_image_edit_2509_fp8_e4m3fn.safetensors' },
  generate_model: { provider: 'comfyui', model: 'trellis_2_int8_convrot.safetensors' },
  texture_model: { provider: 'comfyui', model: '' },
  generate_sound: { provider: 'comfyui', model: 'stable_audio_3_small_sfx.safetensors' },
};

/**
 * Fills in anything missing from the user's setting with the defaults. A provider other than
 * ComfyUI (for example "ollama" typed in by hand) is not accepted and falls back to ComfyUI.
 */
export function imageWithDefaults(partial: Partial<Record<string, Partial<ImageOperationSetting>>> | undefined): ImageOperationSettings {
  const result = {} as ImageOperationSettings;
  for (const name of IMAGE_OPERATION_NAMES) {
    const given = partial?.[name] ?? {};
    result[name] = {
      provider: given.provider && given.provider in IMAGE_PROVIDER_LABELS ? given.provider : DEFAULT_IMAGE_OPERATION_SETTINGS[name].provider,
      model: given.model?.trim() || DEFAULT_IMAGE_OPERATION_SETTINGS[name].model,
    };
    const workflow = given.workflow?.trim();
    if (workflow) { result[name].workflow = workflow; }
  }
  return result;
}
