/**
 * The simple fields of the game design document and the Markdown sections they live in.
 *
 * "Simple" fields are plain text or plain lists (the pitch, the design pillars, ...).
 * Levels and entities are trees and are handled separately.
 *
 * This list is the single description of the document's layout. Three places use it:
 *   - src/gdd/markdown.ts, to write and read the headings in the right order,
 *   - the Game Design webview, to build its form,
 *   - the extension, to check that a field the webview wants to change really exists.
 * Keeping one list means the file, the UI and the checks can never drift apart.
 *
 * This file has no imports from VS Code, so it can also be bundled into the webview.
 */

import type { DesignDocument } from './designDocument';

/** The keys of the simple fields. 'ui.menus' means "the menus list inside the ui object". */
export type SimpleFieldKey =
  | 'pitch' | 'coreLoop' | 'designPillars' | 'genre' | 'audience' | 'tone'
  | 'perspective' | 'controls' | 'engine' | 'multiplayerModel' | 'ui.menus' | 'ui.hud'
  | 'globalSystems' | 'progressionAndEconomy' | 'winLoseAndSaveRules'
  | 'storyAndWorldSetting' | 'scopeAndMilestones';

/** A simple field: its key, its label (also its Markdown heading) and whether it holds text or a list. */
export interface SimpleField {
  key: SimpleFieldKey;
  label: string;
  kind: 'text' | 'list';
  /** A one-line explanation shown under the field in the UI. */
  hint: string;
  /** Suggested values; the UI shows them as a drop-down list but any text is allowed. */
  suggestions?: string[];
}

/**
 * One `## ` section of the document. A section holds either one field directly,
 * several sub-fields (each under its own `### ` heading), or a tree (levels or entities).
 */
export interface SectionDef {
  heading: string;
  field?: SimpleField;
  subfields?: SimpleField[];
  tree?: 'levels' | 'entities';
}

/** The multiplayer models listed in the README. */
export const MULTIPLAYER_MODELS = [
  'Singleplayer',
  'Singleplayer, prepared for possible multiplayer later',
  'Session-based multiplayer',
  'MMO with a server',
  'Other',
];

/** Every `## ` section of the document, in the order the README gives. */
export const GDD_SECTIONS: SectionDef[] = [
  {
    heading: 'Pitch and core loop',
    subfields: [
      { key: 'pitch', label: 'Pitch', kind: 'text', hint: 'A one or two sentence description of the game.' },
      { key: 'coreLoop', label: 'Core loop', kind: 'text', hint: 'The moment-to-moment loop the player repeats.' },
    ],
  },
  {
    heading: 'Design pillars',
    field: { key: 'designPillars', label: 'Design pillars', kind: 'list', hint: 'Three to five principles that settle design disputes, one per line.' },
  },
  {
    heading: 'Genre, audience and tone',
    subfields: [
      { key: 'genre', label: 'Genre', kind: 'text', hint: 'For example platformer, roguelike or strategy.' },
      { key: 'audience', label: 'Audience', kind: 'text', hint: 'Who the game is for.' },
      { key: 'tone', label: 'Tone', kind: 'text', hint: 'For example cosy, tense or comedic.' },
    ],
  },
  {
    heading: 'Perspective and camera',
    field: { key: 'perspective', label: 'Perspective and camera', kind: 'text', hint: 'Top-down, side-on, first-person, isometric and so on.' },
  },
  {
    heading: 'Controls and input',
    field: { key: 'controls', label: 'Controls and input', kind: 'text', hint: 'The input devices supported and the main action mapping.' },
  },
  {
    heading: 'Engine',
    field: { key: 'engine', label: 'Engine', kind: 'text', hint: 'The game engine the project targets.', suggestions: ['Godot', 'Unity', 'Unreal Engine', 'Three.js'] },
  },
  {
    heading: 'Multiplayer model',
    field: { key: 'multiplayerModel', label: 'Multiplayer model', kind: 'text', hint: 'How players share the game.', suggestions: MULTIPLAYER_MODELS },
  },
  {
    heading: 'UI',
    subfields: [
      { key: 'ui.menus', label: 'Menus', kind: 'list', hint: 'The menus of the game, one per line.' },
      { key: 'ui.hud', label: 'HUD', kind: 'list', hint: 'What the in-game HUD shows, one per line.' },
    ],
  },
  { heading: 'Levels', tree: 'levels' },
  { heading: 'Entities', tree: 'entities' },
  {
    heading: 'Global systems',
    field: { key: 'globalSystems', label: 'Global systems', kind: 'list', hint: 'Game-wide rules entities plug into, such as factions, combat or crafting, one per line.' },
  },
  {
    heading: 'Progression and economy',
    field: { key: 'progressionAndEconomy', label: 'Progression and economy', kind: 'text', hint: 'XP, unlocks, currencies, and how rewards flow through the game.' },
  },
  {
    heading: 'Win, lose and save rules',
    field: { key: 'winLoseAndSaveRules', label: 'Win, lose and save rules', kind: 'text', hint: 'End conditions, failure states, and how saving works.' },
  },
  {
    heading: 'Story and world setting',
    field: { key: 'storyAndWorldSetting', label: 'Story and world setting', kind: 'text', hint: 'The premise, setting and narrative structure.' },
  },
  {
    heading: 'Scope and milestones',
    field: { key: 'scopeAndMilestones', label: 'Scope and milestones', kind: 'text', hint: 'Target length, number of levels, and milestones.' },
  },
];

/** Every simple field, in document order. */
export const SIMPLE_FIELDS: SimpleField[] = GDD_SECTIONS.flatMap(s => s.subfields ?? (s.field ? [s.field] : []));

/** True when key names a simple field; used to reject anything else a webview might send. */
export function isSimpleFieldKey(key: string): key is SimpleFieldKey {
  return SIMPLE_FIELDS.some(f => f.key === key);
}

/** Reads a simple field. Text fields return a string, list fields an array of strings. */
export function getField(doc: DesignDocument, key: SimpleFieldKey): string | string[] {
  if (key === 'ui.menus') { return doc.ui.menus; }
  if (key === 'ui.hud') { return doc.ui.hud; }
  // The cast tells TypeScript "trust me, this key exists on the document"; the union type above guarantees it.
  return (doc as unknown as Record<string, string | string[]>)[key];
}

/** Writes a simple field. The value must match the field's kind (text or list). */
export function setField(doc: DesignDocument, key: SimpleFieldKey, value: string | string[]): void {
  if (key === 'ui.menus') { doc.ui.menus = value as string[]; return; }
  if (key === 'ui.hud') { doc.ui.hud = value as string[]; return; }
  (doc as unknown as Record<string, string | string[]>)[key] = value;
}
