/**
 * The image operations: pipeline steps that create images, and which model runs each one.
 *
 * Text operations (ai/operations.ts) run in Ollama or a hosted provider. Image operations run in
 * ComfyUI only: Ollama works with text models, so it is not offered here. Each operation uses one
 * main model file from one of ComfyUI's model folders; the choices are stored in the
 * "brikstep.imageOperations" setting.
 *
 * This file does not import VS Code, so it is unit tested.
 */

/** The steps that generate images. */
export type ImageOperationName = 'generate_concept_art' | 'generate_tpose';

export const IMAGE_OPERATION_NAMES: ImageOperationName[] = ['generate_concept_art', 'generate_tpose'];

export const IMAGE_OPERATION_LABELS: Record<ImageOperationName, string> = {
  generate_concept_art: 'Concept art (prompt to image)',
  generate_tpose: 'T-pose (image editing)',
};

/** Where image operations can run. Only ComfyUI for now; hosted image services may be added later. */
export type ImageProviderName = 'comfyui';

export const IMAGE_PROVIDER_LABELS: Record<ImageProviderName, string> = {
  comfyui: 'ComfyUI',
};

/**
 * The ComfyUI model folder each operation's model comes from, and what kind of model the
 * operation's workflow is built for (other kinds of model will not work with that workflow).
 */
export const IMAGE_MODEL_KIND: Record<ImageOperationName, { folder: string; kind: string }> = {
  generate_concept_art: { folder: 'checkpoints', kind: 'a FLUX schnell checkpoint' },
  generate_tpose: { folder: 'diffusion_models', kind: 'a Qwen-Image-Edit model' },
};

export interface ImageOperationSetting {
  provider: ImageProviderName;
  model: string;
}

export type ImageOperationSettings = Record<ImageOperationName, ImageOperationSetting>;

/** The models Brikstep was tested with (see the README's concept art pipeline). */
export const DEFAULT_IMAGE_OPERATION_SETTINGS: ImageOperationSettings = {
  generate_concept_art: { provider: 'comfyui', model: 'flux1-schnell-fp8.safetensors' },
  generate_tpose: { provider: 'comfyui', model: 'qwen_image_edit_2509_fp8_e4m3fn.safetensors' },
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
  }
  return result;
}
