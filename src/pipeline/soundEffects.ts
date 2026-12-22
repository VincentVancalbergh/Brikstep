/**
 * The logic of the Sound Effects workflow (README: "Sound Effect Generation").
 *
 * An entity's Sound effects list only holds names, such as "footsteps". For each name a text model
 * (or the user) writes a prompt that describes the sound, an audio model makes several sounds from
 * it, and the user picks one. That is stored on the entity (entity.sounds), so it ends up in the
 * design document. As in conceptArt.ts, nothing here uses VS Code, ComfyUI or the file system; that
 * part is in src/workflows/soundEffectsPanel.ts.
 */

import { DesignDocument, Entity, GeneratedSound, slug } from '../model/designDocument';
import { chainOf } from '../model/tree';
import { AiError } from '../errors';
import { addChoice, choose, cleanPrompt } from './conceptArt';

/** The shortest and longest sound that can be asked for, in seconds, and the length when none is set. */
export const SECONDS_RANGE = { min: 1, max: 60 };
export const DEFAULT_SECONDS = 3;

/** Keeps a number of seconds inside SECONDS_RANGE, in tenths; DEFAULT_SECONDS when it is not a number. */
export function checkSeconds(seconds: number): number {
  if (!Number.isFinite(seconds)) { return DEFAULT_SECONDS; }
  return Math.round(Math.min(Math.max(seconds, SECONDS_RANGE.min), SECONDS_RANGE.max) * 10) / 10;
}

function same(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/** What is stored for one sound effect of an entity; undefined when nothing was made for it yet. */
export function soundOf(entity: Entity, name: string): GeneratedSound | undefined {
  return entity.sounds?.find(s => same(s.name, name));
}

/** The same, but creates an empty one the first time. */
export function ensureSound(entity: Entity, name: string): GeneratedSound {
  let sound = soundOf(entity, name);
  if (!sound) {
    sound = { name: name.trim(), files: [] };
    (entity.sounds ??= []).push(sound);
  }
  return sound;
}

/** One sound effect as the tab shows it. */
export interface SoundRow {
  name: string;
  /** False when it has generated sounds but is no longer in the entity's Sound effects list. */
  listed: boolean;
  stored?: GeneratedSound;
}

/** An entity's sound effects: those in its list, then those that only have generated sounds. */
export function soundRows(entity: Entity): SoundRow[] {
  const rows: SoundRow[] = [];
  for (const name of entity.soundEffects) {
    if (name.trim() && !rows.some(r => same(r.name, name))) { rows.push({ name: name.trim(), listed: true, stored: soundOf(entity, name) }); }
  }
  for (const stored of entity.sounds ?? []) {
    if (!rows.some(r => same(r.name, stored.name))) { rows.push({ name: stored.name, listed: false, stored }); }
  }
  return rows;
}

/** Adds a name to the entity's Sound effects list, unless it is there already. */
export function addSoundEffect(entity: Entity, name: string): void {
  const clean = name.replace(/\s+/g, ' ').trim();
  if (clean && !entity.soundEffects.some(s => same(s, clean))) { entity.soundEffects.push(clean); }
}

/** Sets the prompt of a sound effect; an empty text removes it. */
export function setSoundPrompt(entity: Entity, name: string, prompt: string): void {
  const clean = prompt.replace(/\s+/g, ' ').trim();
  if (clean) { ensureSound(entity, name).prompt = clean; } else { delete soundOf(entity, name)?.prompt; }
  forgetEmpty(entity);
}

/** Sets how many seconds a sound effect lasts. */
export function setSoundSeconds(entity: Entity, name: string, seconds: number): void {
  ensureSound(entity, name).seconds = checkSeconds(seconds);
}

/** Adds a generated sound; the first one of a sound effect is chosen automatically. */
export function addSound(entity: Entity, name: string, path: string): void {
  addChoice(ensureSound(entity, name).files, path);
}

/** Chooses the sound with this location, or with `on` false makes that none is chosen. */
export function chooseSound(entity: Entity, name: string, path: string, on: boolean): void {
  const files = soundOf(entity, name)?.files ?? [];
  const index = files.findIndex(f => f.value === path);
  if (index < 0) { throw new RangeError(`${entity.name} has no sound ${path}`); }
  if (on) { choose(files, index); } else { files[index].chosen = false; }
}

/** Removes stored sound effects that hold nothing, so they leave no empty headings in the document. */
function forgetEmpty(entity: Entity): void {
  entity.sounds = entity.sounds?.filter(s => s.prompt || s.seconds !== undefined || s.files.length > 0);
  if (entity.sounds?.length === 0) { delete entity.sounds; }
}

/** The location for a new sound: the effect's name is in it, so the files are easy to recognise. */
export function soundPath(entityId: string, name: string, time: number, seed: number, extension: string): string {
  return `assets/${entityId}/sound-${slug(name) || 'effect'}-${time}-${seed}${extension}`;
}

/**
 * The instruction sent to the text model to describe one sound effect. A name such as "hurt" says
 * little, so the entity, what it is part of and the game's tone are included.
 */
export function buildSoundRequest(entity: Entity, name: string, design: DesignDocument): string {
  const when = (value: unknown, text: string): string[] => (value ? [text] : []);
  const around = chainOf(design.entities, entity.id).slice(0, -1);
  return [
    'Write a prompt for an AI model that makes sound effects, for one sound effect of a video game.',
    'Describe only what is heard: what makes the sound, its material and character, how close it is, and how it starts and ends.',
    'It is a single clean sound, recorded close by, without music, speech or background noise, unless the sound effect itself asks for that.',
    '',
    `Game: ${design.name || 'untitled'}`,
    ...when(design.genre, `Genre: ${design.genre}`),
    ...when(design.tone, `Tone: ${design.tone}`),
    `Entity: ${entity.name}`,
    ...when(entity.description, `Description: ${entity.description}`),
    ...when(around.length, `It is a kind of, or part of: ${around.map(a => a.name).join(' / ')}`),
    `Sound effect: ${name}`,
    '',
    'Examples of good prompts:',
    'Sword swing whooshing through the air, fast motion, clean metallic tone',
    'Wooden door creaking open slowly in an old house, dry, close perspective',
    '',
    'Also choose how long the sound lasts: 1 to 2 seconds for a hit, click or cry, 3 to 6 for an action such as a few footsteps, up to 15 for a continuing sound such as a fire or an engine.',
    '',
    'Reply with exactly two lines and nothing else:',
    'Prompt: <the prompt, at most 40 words>',
    'Seconds: <a whole number>',
  ].join('\n');
}

/**
 * Reads the text model's reply to buildSoundRequest.
 * @throws AiError when there is no usable prompt in it, so a failed reply is never stored.
 */
export function readSoundReply(reply: string): { prompt: string; seconds: number } {
  // Small models like to add stars around the words, so those are allowed: "**Seconds:** 2".
  const seconds = /^[\s*]*(?:seconds|length)[\s*]*:[\s*]*(\d+(?:\.\d+)?)/im.exec(reply);
  const text = reply.replace(/^[\s*]*(?:seconds|length)[\s*]*:.*$/gim, '').replace(/^[\s*]*prompt[\s*]*:[\s*]*/im, '');
  if (!text.trim()) { throw new AiError('The text model did not return a usable prompt. Try again or choose another model.', `Reply: ${JSON.stringify(reply)}`); }
  return { prompt: cleanPrompt(text), seconds: checkSeconds(seconds ? Number(seconds[1]) : NaN) };
}
