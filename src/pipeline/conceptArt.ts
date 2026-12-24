/**
 * The logic of the concept art pipeline (README: "Description-to-concept-art pipeline").
 *
 * The pipeline has four steps per entity:
 *   1. prompts        - a text model turns the entity's description into image prompts,
 *   2. conceptImages  - FLUX turns the chosen prompt into concept images,
 *   3. crop           - the user picks a concept image and draws a rectangle around the figure,
 *   4. tPoses         - Qwen-Image-Edit redraws the cropped figure as a T-pose on a white background.
 *
 * Everything is stored on the entity (entity.conceptArt), so it ends up in the design document.
 * The functions here only change that data; running the models and saving files happens in the
 * extension (src/workflows/conceptArtPanel.ts). Keeping this file free of VS Code, ComfyUI and the
 * file system makes it easy to test.
 */

import { Choice, ConceptArtState, CropArea, DesignDocument, Entity, LinkedFile, isGenerated, assemblyOf, meshParts } from '../model/designDocument';
import { AiError } from '../errors';

/** The steps that produce options. The crop step is done by hand, so it is not in this list. */
export type GeneratedStep = 'prompts' | 'conceptImages' | 'tPoses';

/** The steps as shown in the UI, in order. */
export const CONCEPT_STEPS: { id: GeneratedStep | 'crop'; label: string; description: string }[] = [
  { id: 'prompts', label: '1. Description to prompt', description: 'A text model turns the description into an image prompt.' },
  { id: 'conceptImages', label: '2. Prompt to concept art', description: 'FLUX generates concept images from the chosen prompt.' },
  { id: 'crop', label: '3. Concept art selection', description: 'Pick a concept image and crop it to the figure.' },
  { id: 'tPoses', label: '4. Concept art to T-pose', description: 'Qwen-Image-Edit redraws the figure in a T-pose on a white background.' },
];

/** Returns the entity's concept art state, creating an empty one the first time. */
export function ensureState(entity: Entity): ConceptArtState {
  if (!entity.conceptArt) {
    entity.conceptArt = { prompts: [], conceptImages: [], tPoses: [] };
  }
  return entity.conceptArt;
}

/**
 * Adds a generated option. The first option of a list is chosen automatically, so a bulk run can
 * continue to the next step straight away; the user can choose another option at any time.
 */
export function addChoice(list: Choice[], value: string): void {
  list.push({ value, chosen: !list.some(c => c.chosen) });
}

/** Marks the option at `index` as the chosen one (and every other option as not chosen). */
export function choose(list: Choice[], index: number): void {
  if (index < 0 || index >= list.length) { throw new RangeError(`There is no option ${index + 1}`); }
  list.forEach((c, i) => { c.chosen = i === index; });
}

/** The value of the chosen option, or undefined when nothing is chosen. */
export function chosenValue(list: Choice[] | undefined): string | undefined {
  return list?.find(c => c.chosen)?.value;
}

/** The prompt the next steps use: what the user typed or edited, or else the chosen option. */
export function promptOf(entity: Entity | undefined): string | undefined {
  return entity?.conceptArt?.prompt ?? chosenValue(entity?.conceptArt?.prompts);
}

/**
 * Stores the text of the prompt box. The options stay as they are, so an edited option can be
 * chosen again. An empty box means no prompt, so nothing stays chosen either.
 */
export function setPrompt(entity: Entity, text: string): void {
  const value = text.trim().replace(/\s*\n\s*/g, ' ');
  if (!value && !entity.conceptArt) { return; }
  const state = ensureState(entity);
  delete state.prompt;
  if (!value) {
    state.prompts.forEach(c => { c.chosen = false; });
  } else if (value !== chosenValue(state.prompts)) {
    state.prompt = value;
  }
}

/** Adds a generated prompt. It is only chosen by itself when the entity has no prompt yet. */
export function addPrompt(entity: Entity, value: string): void {
  const chosen = !promptOf(entity);
  ensureState(entity).prompts.push({ value, chosen });
}

/**
 * Picking a different concept image invalidates the crop, which was drawn on the old image.
 * This sets the chosen image and clears the crop when the choice changed.
 */
export function chooseConceptImage(state: ConceptArtState, index: number): void {
  const before = chosenValue(state.conceptImages);
  choose(state.conceptImages, index);
  if (chosenValue(state.conceptImages) !== before) { delete state.crop; }
}

/** Stores the crop rectangle, rounded to whole pixels and checked to be a real rectangle. */
export function setCrop(state: ConceptArtState, crop: CropArea): void {
  const rounded = {
    x: Math.max(0, Math.round(crop.x)),
    y: Math.max(0, Math.round(crop.y)),
    width: Math.round(crop.width),
    height: Math.round(crop.height),
  };
  if (rounded.width < 16 || rounded.height < 16) { throw new RangeError('The crop area is too small; drag a larger rectangle around the figure.'); }
  if (!chosenValue(state.conceptImages)) { throw new RangeError('Choose a concept image before cropping.'); }
  state.crop = rounded;
}

// ---------------------------------------------------------------------------------------------
// Linked files (the entity's Files list) as options
// ---------------------------------------------------------------------------------------------

/**
 * The file types of the Files list that can stand in for each step's results: a linked Prompt
 * file holds a prompt, a Concept or Cropped Concept is a concept image, a T-Pose a T-pose.
 */
export const LINKED_TYPES: Record<GeneratedStep, string[]> = {
  prompts: ['Prompt'],
  conceptImages: ['Concept', 'Cropped Concept'],
  tPoses: ['T-Pose'],
};

/** The entity's linked files of the given types (upper or lower case does not matter) that have a location. */
export function linkedFilesOf(entity: { files?: LinkedFile[] }, types: string[]): LinkedFile[] {
  const wanted = types.map(t => t.toLowerCase());
  return (entity.files ?? []).filter(f => f.path.trim() && wanted.includes(f.type.trim().toLowerCase()));
}

/** An option of a step as the Concept art tab shows it: a result, or a linked file. */
export interface StepOption extends Choice {
  /** For an option that comes from the Files list: that file. */
  linked?: LinkedFile;
}

/**
 * The options of a step: its stored results, then the entity's linked files of the matching
 * types that are not among them yet. A linked option is only stored once the user chooses it.
 * For prompts the option's value is the text in the file, given in `promptTexts` by path.
 */
export function stepOptions(entity: Entity, step: GeneratedStep, promptTexts: Map<string, string> = new Map()): StepOption[] {
  const stored = entity.conceptArt?.[step] ?? [];
  const valueOf = (file: LinkedFile) => step === 'prompts' ? promptTexts.get(file.path) : file.path;
  const linked = linkedFilesOf(entity, LINKED_TYPES[step]).filter(f => valueOf(f));
  const options: StepOption[] = stored.map(c => {
    const file = linked.find(f => valueOf(f) === c.value);
    return file ? { ...c, linked: file } : { ...c };
  });
  for (const file of linked) {
    const value = valueOf(file)!;
    if (!options.some(o => o.value === value)) { options.push({ value, chosen: false, linked: file }); }
  }
  return options;
}

/**
 * Chooses option `index` of stepOptions. A linked file is first added to the step's results, so
 * the next steps use it like a generated one. A Cropped Concept is already cropped to the figure,
 * so choosing it sets the crop to the whole image, when its size (`imageSize`) is known.
 */
export function chooseOption(entity: Entity, step: GeneratedStep, index: number, promptTexts?: Map<string, string>,
                             imageSize?: { width: number; height: number }): void {
  const options = stepOptions(entity, step, promptTexts);
  const option = options[index];
  if (!option) { throw new RangeError(`There is no option ${index + 1}`); }
  const state = ensureState(entity);
  let stored = state[step].findIndex(c => c.value === option.value);
  if (stored < 0) {
    state[step].push({ value: option.value, chosen: false });
    stored = state[step].length - 1;
  }
  if (step === 'conceptImages') {
    chooseConceptImage(state, stored);
    if (option.linked && same(option.linked.type, 'Cropped Concept') && imageSize && !state.crop) {
      state.crop = { x: 0, y: 0, width: Math.round(imageSize.width), height: Math.round(imageSize.height) };
    }
  } else {
    choose(state[step], stored);
  }
  if (step === 'prompts' && state.prompt) {
    // The chosen option replaces the text in the prompt box. Keep that text as an option, so it is not lost.
    if (!options.some(o => o.value === state.prompt)) { state.prompts.push({ value: state.prompt, chosen: false }); }
    delete state.prompt;
  }
}

/**
 * Undoes choosing option `index` of stepOptions, so nothing is chosen in this step (a prompt the
 * user typed or edited stays). A linked file
 * is only stored because it was chosen, so it leaves the results (it stays an option through the
 * Files list). The crop goes with the concept image it was drawn on.
 */
export function unchooseOption(entity: Entity, step: GeneratedStep, index: number, promptTexts?: Map<string, string>): void {
  const option = stepOptions(entity, step, promptTexts)[index];
  if (!option?.chosen || !entity.conceptArt) { return; }
  const state = entity.conceptArt;
  if (option.linked) {
    state[step] = state[step].filter(c => c.value !== option.value);
  } else {
    state[step].forEach(c => { c.chosen = false; });
  }
  if (step === 'conceptImages') { delete state.crop; }
}

function same(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/** Explains why an entity cannot run a step yet, or returns undefined when it can. */
export function notReadyReason(entity: Entity, step: GeneratedStep): string | undefined {
  if (!isGenerated(entity)) { return 'Its type is None: it is a grouping entry, not generated'; }
  const s = entity.conceptArt;
  switch (step) {
    case 'prompts':
      return entity.description.trim() || entity.visualHints.length > 0 ? undefined : 'Needs a description or visual hints';
    case 'conceptImages':
      return promptOf(entity) ? undefined : 'Needs a prompt';
    case 'tPoses':
      if (!chosenValue(s?.conceptImages)) { return 'Needs a chosen concept image'; }
      return s?.crop ? undefined : 'Needs a crop around the figure';
  }
}

/**
 * The instruction sent to the text model for step 1. It includes the game's genre, tone and
 * perspective, so the art fits the game, and asks for the prompt only.
 */
export function buildPromptRequest(entity: Entity, design: DesignDocument): string {
  // `when(condition, text)` gives the text only when the field is filled in, so empty fields leave no line.
  const when = (value: unknown, text: string): string[] => (value ? [text] : []);
  // A 3D part (see meshParts) is drawn on its own; a mesh made of parts names them.
  const assembly = assemblyOf(design, entity);
  const parts = meshParts(design, entity);
  return [
    'Write one image-generation prompt for concept art of a single game character or object.',
    'Show the full body, centred, on a plain light grey background, in a consistent stylized game-art style.',
    '',
    `Game: ${design.name || 'untitled'}`,
    ...when(design.genre, `Genre: ${design.genre}`),
    ...when(design.tone, `Tone: ${design.tone}`),
    ...when(design.perspective, `Perspective: ${design.perspective}`),
    `Entity: ${entity.name}`,
    ...when(entity.description, `Description: ${entity.description}`),
    ...when(entity.visualHints.length, `Visual hints: ${entity.visualHints.join(', ')}`),
    ...when(entity.visualType, `Type: ${entity.visualType}`),
    ...when(assembly, `It is one part of ${assembly?.name}: show only this part, on its own.`),
    ...when(parts.length, `It is made of these parts: ${parts.map(p => p.name).join(', ')}.`),
    ...when(entity.visualType === 'Cloth', 'It is cloth: show it as one thin layer of fabric, laid out so its whole shape is visible.'),
    '',
    'Reply with the prompt only, as one paragraph of at most 60 words, without quotes or explanation.',
  ].join('\n');
}

/**
 * Cleans up the text model's reply: removes code fences, quotes and a leading "Prompt:".
 * Throws an AiError when nothing usable is left, so a failed reply is never stored as a prompt.
 */
export function cleanPrompt(reply: string): string {
  let text = reply.trim();
  text = text.replace(/^```[a-z]*\s*|\s*```$/gi, '').trim();
  text = text.replace(/^(image[- ]generation )?prompt\s*:\s*/i, '').trim();
  text = text.replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').trim();
  text = text.replace(/\s*\n\s*/g, ' ');
  if (text.length < 10) {
    throw new AiError('The text model did not return a usable prompt. Try again or choose another model.', `Reply: ${JSON.stringify(reply)}`);
  }
  return text;
}
