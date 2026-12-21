/**
 * The logic of the 3D Entities workflow (README: "Concept-art-to-3D-model pipeline").
 *
 * Per entity, a picture of the figure (its chosen T-pose) is turned into several 3D models, and the
 * user picks one to continue with. The models are stored on the entity (entity.models), so they end
 * up in the design document. As in conceptArt.ts, nothing here uses VS Code, ComfyUI or the file
 * system; that part is in src/workflows/entities3dPanel.ts.
 */

import { CropArea, Entity, LinkedFile, isMeshType } from '../model/designDocument';
import { StepOption, addChoice, choose, chosenValue, linkedFilesOf } from './conceptArt';

/** The file types of the Files list that are offered as models, next to the generated ones. */
export const LINKED_MODEL_TYPES = ['Low-Poly Model', 'High-Poly Model', 'Very High-Poly Model'];

/** The smallest and largest number of faces (triangles) the user can ask for. */
export const FACES_RANGE = { min: 500, max: 1000000 };

/** Keeps a typed number of faces inside FACES_RANGE; `fallback` is used when it is not a number. */
export function checkFaces(faces: number, fallback: number): number {
  if (!Number.isFinite(faces)) { return fallback; }
  return Math.round(Math.min(Math.max(faces, FACES_RANGE.min), FACES_RANGE.max));
}

/** The picture a 3D model is made from. */
export interface SourcePicture {
  /** The picture's location, as stored in the design document. */
  path: string;
  /** What the tab calls it. */
  label: string;
  /** The part of the picture to use, for a concept image the user cropped to the figure. */
  crop?: CropArea;
}

/**
 * The picture to make the entity's model from: the chosen T-pose, or else its first linked T-Pose
 * file. With `useConcept`, an entity without either uses its chosen concept image (cropped, if the
 * user did that): good for objects such as a sword, which have no pose.
 */
export function sourcePicture(entity: Entity, useConcept: boolean): SourcePicture | undefined {
  const tPose = chosenValue(entity.conceptArt?.tPoses);
  if (tPose) { return { path: tPose, label: 'T-pose' }; }
  const linked = linkedFilesOf(entity, ['T-Pose'])[0];
  if (linked) { return { path: linked.path, label: 'Linked T-pose' }; }
  const concept = useConcept ? chosenValue(entity.conceptArt?.conceptImages) : undefined;
  return concept ? { path: concept, label: 'Concept image', crop: entity.conceptArt?.crop } : undefined;
}

/** Explains why no 3D model can be made for an entity yet, or returns undefined when one can. */
export function modelNotReadyReason(entity: Entity, useConcept: boolean): string | undefined {
  if (!isMeshType(entity.visualType)) { return 'Its type is not a 3D type'; }
  if (sourcePicture(entity, useConcept)) { return undefined; }
  return useConcept ? 'Needs a chosen T-pose or concept image' : 'Needs a chosen T-pose';
}

/** Adds a generated model; the first one of an entity is chosen automatically. */
export function addModel(entity: Entity, path: string): void {
  entity.models ??= [];
  addChoice(entity.models, path);
}

/** The models the tab shows for an entity: the stored ones, then linked models not chosen before. */
export function modelOptions(entity: Entity): StepOption[] {
  const linked = LINKED_MODEL_TYPES.flatMap(type => linkedFilesOf(entity, [type]));
  const options: StepOption[] = (entity.models ?? []).map(m => {
    const file: LinkedFile | undefined = linked.find(f => f.path === m.value);
    return file ? { ...m, linked: file } : { ...m };
  });
  for (const file of linked) {
    if (!options.some(o => o.value === file.path)) { options.push({ value: file.path, chosen: false, linked: file }); }
  }
  return options;
}

/**
 * Chooses the model with this location. It is named by its location, not its position, because the
 * list can grow while a run is busy. A linked model is first added to the entity's models.
 */
export function chooseModel(entity: Entity, path: string): void {
  if (!modelOptions(entity).some(o => o.value === path)) { throw new RangeError(`${entity.name} has no model ${path}`); }
  const models = entity.models ??= [];
  if (!models.some(m => m.value === path)) { models.push({ value: path, chosen: false }); }
  choose(models, models.findIndex(m => m.value === path));
}

/** The location of the preview picture Brikstep saves next to a generated model. */
export function previewPath(modelPath: string): string {
  return modelPath.replace(/\.[a-z0-9]+$/i, '') + '.png';
}
