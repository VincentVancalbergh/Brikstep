House rules for Brikstep (a VS Code extension written in TypeScript):
- Keep every existing `export` keyword. Anything another file imports must be exported.
- Tests live in src/test/ and import siblings with paths like "../storage" and "../model/designDocument" (never "../src/...").
- Tests use only: import { describe, it, beforeEach, afterEach } from "node:test"; import * as assert from "node:assert/strict";
  Because of `import * as assert`, assert itself is not a function: never write assert(x), always assert.ok(x). Never use Jest (jest.fn, expect).
- Runtime code uses only Node built-ins and the VS Code API. Use the global fetch, never node-fetch.
- Only src/extension.ts may import "vscode".
- IMPORTS: before answering, check that every type, interface and function you use is imported at the top of
  the file from the module that exports it (see the API summary). Missing imports have been the most common error.
- COMMENTS: the maker is new to TypeScript and VS Code extensions. Start the file with a short comment that explains
  what the file is for and how it fits into the extension. Give every exported function, interface and class a
  one or two sentence comment in plain English (JSDoc /** ... */ style). Add short inline comments before any
  block whose purpose is not obvious, and explain VS Code concepts (activation, commands, webviews, view providers,
  disposables, postMessage) the first time a file uses them. Do not comment trivial lines.
- Output format: for each file, a line `### FILE: <path>` and then the COMPLETE file in one fenced code block.
  Output nothing else.

=== API SUMMARY (exported symbols of each module) ===
src/errors.ts:
  export class BrikstepError extends Error
  export class GddParseError extends BrikstepError
  export class AiError extends BrikstepError {}
  export class ComfyError extends BrikstepError {}
  export function errorMessage(error: unknown): string
src/extension.ts:
  export function activate(context: vscode.ExtensionContext): void
  export function deactivate(): void {}
src/gddFile.ts:
  export const GDD_SUFFIX = '.gdd.md';
  export const GAME_DESIGN_VIEW_TYPE = 'brikstep.gameDesign';
  export function rememberDocument(uri: vscode.Uri): void
  export async function chooseDesignDocument(options: { ask: boolean }): Promise<vscode.Uri | undefined>
  export async function createDesignDocument(): Promise<vscode.Uri | undefined>
  export async function openInGameDesign(uri: vscode.Uri): Promise<void>
  export async function openAsText(uri: vscode.Uri): Promise<void>
  export function readDesign(document: vscode.TextDocument): { design: DesignDocument } | { error: GddParseError }
  export async function changeDesign(document: vscode.TextDocument, change: (design: DesignDocument) => void, options: { save: boolean }): Promise<DesignDocument>
src/report.ts:
  export function output(): vscode.OutputChannel
  export function log(message: string): void
  export function reportError(error: unknown, context: string): string
src/settings.ts:
  export function ollamaHost(): string
  export function comfyuiHost(): string
  export function operationSettings(): OperationSettings
  export async function saveOperation(operation: string, provider: string, model: string): Promise<void>
  export async function aiState(): Promise<AiState>
src/ai/comfyui.ts:
  export interface ComfyImageRef
  export function buildFluxWorkflow(prompt: string, seed: number, width = 768, height = 1024, filenamePrefix = 'brikstep'): Record<string, unknown>
  export const TPOSE_INSTRUCTION =
  export function buildTPoseWorkflow(imageName: string, crop: { x: number; y: number; width: number; height: number }, seed: number, filenamePrefix = 'brikstep-tpose'): Record<string, unknown>
  export class ComfyClient
  export async function generateImages(client: ComfyClient, workflows: Record<string, unknown>[], pollMs = 2000): Promise<Buffer[]>
src/ai/operations.ts:
  export interface Backend
  export class OllamaBackend implements Backend
  export class HostedBackend implements Backend
  export type OperationName = 'draft_mechanics' | 'generate_level_description' | 'write_store_copy' | 'describe_entity' | 'import_design_document';
  export const OPERATION_NAMES: OperationName[] = [
  export const OPERATION_LABELS: Record<OperationName, string> =
  export type ProviderName = 'ollama' | 'ollama-cloud' | 'claude-code' | 'codex' | 'copilot' | 'gemini';
  export const PROVIDER_LABELS: Record<ProviderName, string> =
  export interface OperationSetting
  export type OperationSettings = Record<OperationName, OperationSetting>;
  export const DEFAULT_OPERATION_SETTINGS: OperationSettings =
  export function createBackend(setting: OperationSetting, ollamaHost: string, contextTokens?: number): Backend
  export function withDefaults(partial: Partial<Record<string, Partial<OperationSetting>>> | undefined): OperationSettings
  export async function listOllamaModels(ollamaHost: string): Promise<string[]>
  export async function unloadOllamaModels(ollamaHost: string): Promise<string[]>
src/gdd/markdown.ts:
  export const UNTITLED = 'Untitled game';
  export function serializeGdd(doc: DesignDocument): string
  export function parseGdd(text: string): DesignDocument
  export function slug(name: string): string
src/model/designDocument.ts:
  export interface DesignDocument
  export interface Level
  export interface Area
  export interface Entity
  export const VISUAL_TYPES = [
  export type VisualType = typeof VISUAL_TYPES[number];
  export interface Choice
  export interface CropArea
  export interface ConceptArtState
  export function createEmptyDesign(): DesignDocument
  export function addEntity(doc: DesignDocument, entity: Entity): void
  export function reParentEntity(doc: DesignDocument, id: string, newParentId: string | undefined): void
  export function entityChain(doc: DesignDocument, id: string): Entity[]
  export function addLevel(doc: DesignDocument, name: string): Level
  export function addArea(doc: DesignDocument, parentPath: number[], name: string): Area
  export function setMusic(doc: DesignDocument, path: number[], music: string | undefined): void
  export function renameLevelNode(doc: DesignDocument, path: number[], name: string): void
  export function removeLevelNode(doc: DesignDocument, path: number[]): void
  export function effectiveMusic(doc: DesignDocument, path: number[]): string | undefined
  export function updateEntity(doc: DesignDocument, id: string, changes: Partial<Omit<Entity, 'id' | 'parentId'>>): void
  export function removeEntity(doc: DesignDocument, id: string): void
  export function childEntities(doc: DesignDocument, parentId?: string): Entity[]
  export function effectiveMechanics(doc: DesignDocument, id: string): { [key: string]: any }
src/model/fields.ts:
  export type SimpleFieldKey =
  export interface SimpleField
  export interface SectionDef
  export const MULTIPLAYER_MODELS = [
  export const GDD_SECTIONS: SectionDef[] = [
  export const SIMPLE_FIELDS: SimpleField[] = GDD_SECTIONS.flatMap(s => s.subfields ?? (s.field ? [s.field] : []));
  export function isSimpleFieldKey(key: string): key is SimpleFieldKey
  export function getField(doc: DesignDocument, key: SimpleFieldKey): string | string[]
  export function setField(doc: DesignDocument, key: SimpleFieldKey, value: string | string[]): void
src/model/presets.ts:
  export const presetNames = (): string[] =>
  export function createPreset(name: string): DesignDocument
src/pipeline/bulk.ts:
  export interface BulkResult<T>
  export interface BulkOptions<T>
  export async function runBulk<T>(items: T[], work: (item: T) => Promise<void>, options: BulkOptions<T>): Promise<BulkResult<T>>
src/pipeline/conceptArt.ts:
  export type GeneratedStep = 'prompts' | 'conceptImages' | 'tPoses';
  export const CONCEPT_STEPS: { id: GeneratedStep | 'crop'; label: string; description: string }[] = [
  export function ensureState(entity: Entity): ConceptArtState
  export function addChoice(list: Choice[], value: string): void
  export function choose(list: Choice[], index: number): void
  export function chosenValue(list: Choice[] | undefined): string | undefined
  export function chooseConceptImage(state: ConceptArtState, index: number): void
  export function setCrop(state: ConceptArtState, crop: CropArea): void
  export function notReadyReason(entity: Entity, step: GeneratedStep): string | undefined
  export function buildPromptRequest(entity: Entity, design: DesignDocument): string
  export function cleanPrompt(reply: string): string
src/shared/messages.ts:
  export interface Status
  export interface AiState
  export type WorkflowId =
  export type GameDesignToWebview =
  export interface EntityChanges
  export type GameDesignFromWebview =
  export type ConceptStepId = 'prompts' | 'conceptImages' | 'tPoses';
  export interface ImageChoice extends Choice
  export interface ConceptEntityView
  export type ConceptToWebview =
  export type ConceptFromWebview =
src/webview/common.ts:
  export function connect<FromExtension, ToExtension>(onMessage: (message: FromExtension) => void): (message: ToExtension) => void
  export function h<K extends keyof HTMLElementTagNameMap>(tag: K, options: ElementOptions = {}, ...children: (Node | string | null | undefined | false)[]): HTMLElementTagNameMap[K]
  export function setValue(el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string): void
  export function debounce<A extends unknown[]>(fn: (...args: A) => void, ms: number): (...args: A) => void
  export function linesToList(text: string): string[]
  export function statusLine(): { el: HTMLElement; show: (status: Status | null) => void }
src/workflows/conceptArtPanel.ts:
  export class ConceptArtPanel
src/workflows/gameDesignEditor.ts:
  export class GameDesignEditorProvider implements vscode.CustomTextEditorProvider
src/workflows/importDocument.ts:
  export async function importDesignDocument(target: vscode.TextDocument, showStatus: (status: Status | null) => void): Promise<void>
src/workflows/menu.ts:
  export interface Workflow
  export const WORKFLOWS: Workflow[] = [
  export class WorkflowMenuProvider implements vscode.TreeDataProvider<Workflow>
src/workflows/webviewHtml.ts:
  export function webviewHtml(webview: vscode.Webview, extensionUri: vscode.Uri, script: string, title: string): string
  export function plannedHtml(webview: vscode.Webview, extensionUri: vscode.Uri, title: string, description: string): string
=== END API SUMMARY ===



=== CURRENT src/model/presets.ts ===
// This file contains preset game designs that serve as starting points for users.
// Each preset pre-fills the Game Design fields with specific values, which users can then modify as needed.
// Presets are listed in the README's Presets section.

import { DesignDocument, createEmptyDesign } from "./designDocument";

/**
 * Returns an array of available preset names.
 * @returns An array of strings representing the names of the presets.
 */
export const presetNames = (): string[] => {
  return [
    "Blank",
    "Platformer",
    "Action RPG",
    "Roguelike",
    "Survival crafting",
    "Puzzle",
    "Infinite runner",
    "Narrative adventure",
    "Top-down shooter",
    "Strategy",
    "Idle or clicker",
    "Multiplayer arena",
    "MMO"
  ];
};

/**
 * Creates a new DesignDocument based on the specified preset name.
 * @param name - The name of the preset to create.
 * @returns A DesignDocument initialized with the values from the specified preset.
 * @throws Will throw an error if the specified preset name is not found.
 */
export function createPreset(name: string): DesignDocument {
  switch (name) {
    // Blank - No predefined settings, serves as a clean slate.
    case "Blank":
      return createEmptyDesign();
    
    // Platformer - side-on, singleplayer, levels with music, HP and lives.
    case "Platformer":
      return {
        ...createEmptyDesign(),
        perspective: "side-on",
        multiplayerModel: "Singleplayer",
        levels: [{ name: "Level 1", areas: [{ name: "Area 1", subareas: [] }] }],
        entities: [
          {
            id: "player",
            name: "Player",
            description: "The main character",
            visualHints: [],
            animations: [],
            soundEffects: [],
            mechanics: { HP: 100, lives: 3 }
          }
        ],
        globalSystems: ["HP", "lives"],
        progressionAndEconomy: "Collect items, level up",
        winLoseAndSaveRules: "Lose all lives",
        storyAndWorldSetting: "A platformer game",
        scopeAndMilestones: "10 levels"
      };
    
    // Action RPG - third-person or isometric, singleplayer, levels with music, HP and mana.
    case "Action RPG":
      return {
        ...createEmptyDesign(),
        perspective: "third-person or isometric",
        multiplayerModel: "Singleplayer",
        levels: [{ name: "Level 1", areas: [{ name: "Area 1", subareas: [] }] }],
        entities: [
          {
            id: "player",
            name: "Player",
            description: "The main character",
            visualHints: [],
            animations: [],
            soundEffects: [],
            mechanics: { HP: 100, mana: 50 }
          }
        ],
        globalSystems: ["stats", "loot", "progression"],
        progressionAndEconomy: "Level up, gain new abilities",
        winLoseAndSaveRules: "Defeat the final boss",
        storyAndWorldSetting: "An RPG game",
        scopeAndMilestones: "10 levels"
      };
    
    // Roguelike - top-down or isometric, singleplayer, permadeath, randomly generated levels.
    case "Roguelike":
      return {
        ...createEmptyDesign(),
        perspective: "top-down or isometric",
        multiplayerModel: "Singleplayer",
        levels: [{ name: "Level 1", areas: [{ name: "Area 1", subareas: [] }] }],
        entities: [
          {
            id: "player",
            name: "Player",
            description: "The main character",
            visualHints: [],
            animations: [],
            soundEffects: [],
            mechanics: { HP: 100 }
          }
        ],
        globalSystems: ["permadeath"],
        progressionAndEconomy: "Randomly generated levels",
        winLoseAndSaveRules: "Die and restart",
        storyAndWorldSetting: "A roguelike game",
        scopeAndMilestones: "Procedurally generated levels"
      };
    
    // Survival crafting - top-down, singleplayer, crafting, hunger, warmth.
    case "Survival crafting":
      return {
        ...createEmptyDesign(),
        perspective: "top-down",
        multiplayerModel: "Singleplayer",
        levels: [{ name: "World", areas: [{ name: "Area 1", subareas: [] }] }],
        entities: [
          {
            id: "player",
            name: "Player",
            description: "The main character",
            visualHints: [],
            animations: [],
            soundEffects: [],
            mechanics: { hunger: 100, warmth: 100 }
          }
        ],
        globalSystems: ["crafting", "hunger", "warmth"],
        progressionAndEconomy: "Craft items to survive",
        winLoseAndSaveRules: "Starve or freeze",
        storyAndWorldSetting: "A survival crafting game",
        scopeAndMilestones: "Open world"
      };
    
    // Puzzle - top-down, singleplayer, solve puzzles.
    case "Puzzle":
      return {
        ...createEmptyDesign(),
        perspective: "top-down",
        multiplayerModel: "Singleplayer",
        levels: [{ name: "Level 1", areas: [{ name: "Area 1", subareas: [] }] }],
        entities: [
          {
            id: "player",
            name: "Player",
            description: "The main character",
            visualHints: [],
            animations: [],
            soundEffects: [],
            mechanics: {}
          }
        ],
        globalSystems: [],
        progressionAndEconomy: "Solve puzzles",
        winLoseAndSaveRules: "Complete all puzzles",
        storyAndWorldSetting: "A puzzle game",
        scopeAndMilestones: "10 levels"
      };
    
    // Infinite runner - side-on or behind-the-character, singleplayer, score, progression.
    case "Infinite runner":
      return {
        ...createEmptyDesign(),
        perspective: "side-on or behind-the-character",
        multiplayerModel: "Singleplayer",
        levels: [{ name: "Track", areas: [{ name: "Area 1", subareas: [] }] }],
        entities: [
          {
            id: "player",
            name: "Player",
            description: "The main character",
            visualHints: [],
            animations: [],
            soundEffects: [],
            mechanics: { score: 0, progression: 0 }
          },
          {
            id: "obstacle",
            name: "Obstacle",
            description: "An obstacle to avoid",
            visualHints: [],
            animations: [],
            soundEffects: [],
            mechanics: {}
          },
          {
            id: "collectible",
            name: "Collectible",
            description: "A collectible item",
            visualHints: [],
            animations: [],
            soundEffects: [],
            mechanics: {}
          },
          {
            id: "power-up",
            name: "Power-up",
            description: "A power-up item",
            visualHints: [],
            animations: [],
            soundEffects: [],
            mechanics: {}
          }
        ],
        globalSystems: ["score", "progression"],
        progressionAndEconomy: "Collect power-ups, avoid obstacles",
        winLoseAndSaveRules: "Avoid all obstacles",
        storyAndWorldSetting: "An infinite runner game",
        scopeAndMilestones: "Endless track"
      };
    
    // Narrative adventure - top-down, singleplayer, explore and interact.
    case "Narrative adventure":
      return {
        ...createEmptyDesign(),
        perspective: "top-down",
        multiplayerModel: "Singleplayer",
        levels: [{ name: "Level 1", areas: [{ name: "Area 1", subareas: [] }] }],
        entities: [
          {
            id: "player",
            name: "Player",
            description: "The main character",
            visualHints: [],
            animations: [],
            soundEffects: [],
            mechanics: {}
          }
        ],
        globalSystems: [],
        progressionAndEconomy: "Explore and interact",
        winLoseAndSaveRules: "Complete the story",
        storyAndWorldSetting: "A narrative adventure game",
        scopeAndMilestones: "Branching structure"
      };
    
    // Top-down shooter - top-down, session-based multiplayer, HP.
    case "Top-down shooter":
      return {
        ...createEmptyDesign(),
        perspective: "top-down",
        multiplayerModel: "Session-based multiplayer",
        levels: [{ name: "Level 1", areas: [{ name: "Area 1", subareas: [] }] }],
        entities: [
          {
            id: "player",
            name: "Player",
            description: "The main character",
            visualHints: [],
            animations: [],
            soundEffects: [],
            mechanics: { HP: 100 }
          }
        ],
        globalSystems: ["HP"],
        progressionAndEconomy: "Kill enemies, collect items",
        winLoseAndSaveRules: "Defeat all enemies",
        storyAndWorldSetting: "A top-down shooter game",
        scopeAndMilestones: "10 levels"
      };
    
    // Strategy - top-down or isometric, session-based multiplayer, HP.
    case "Strategy":
      return {
        ...createEmptyDesign(),
        perspective: "top-down or isometric",
        multiplayerModel: "Session-based multiplayer",
        levels: [{ name: "Level 1", areas: [{ name: "Area 1", subareas: [] }] }],
        entities: [
          {
            id: "player",
            name: "Player",
            description: "The main character",
            visualHints: [],
            animations: [],
            soundEffects: [],
            mechanics: { HP: 100 }
          }
        ],
        globalSystems: ["HP"],
        progressionAndEconomy: "Build units, manage resources",
        winLoseAndSaveRules: "Defeat the enemy",
        storyAndWorldSetting: "A strategy game",
        scopeAndMilestones: "10 levels"
      };
    
    // Idle or clicker - top-down, singleplayer, score.
    case "Idle or clicker":
      return {
        ...createEmptyDesign(),
        perspective: "top-down",
        multiplayerModel: "Singleplayer",
        levels: [{ name: "Level 1", areas: [{ name: "Area 1", subareas: [] }] }],
        entities: [
          {
            id: "player",
            name: "Player",
            description: "The main character",
            visualHints: [],
            animations: [],
            soundEffects: [],
            mechanics: { score: 0 }
          }
        ],
        globalSystems: ["score"],
        progressionAndEconomy: "Click to progress",
        winLoseAndSaveRules: "Reach a high score",
        storyAndWorldSetting: "An idle or clicker game",
        scopeAndMilestones: "High score"
      };
    
    // Multiplayer arena - top-down, session-based multiplayer, HP.
    case "Multiplayer arena":
      return {
        ...createEmptyDesign(),
        perspective: "top-down",
        multiplayerModel: "Session-based multiplayer",
        levels: [{ name: "Arena", areas: [{ name: "Area 1", subareas: [] }] }],
        entities: [
          {
            id: "player",
            name: "Player",
            description: "The main character",
            visualHints: [],
            animations: [],
            soundEffects: [],
            mechanics: { HP: 100 }
          }
        ],
        globalSystems: ["HP"],
        progressionAndEconomy: "Fight opponents, collect items",
        winLoseAndSaveRules: "Win the match",
        storyAndWorldSetting: "A multiplayer arena game",
        scopeAndMilestones: "Matches"
      };
    
    // MMO - top-down or isometric, MMO with a server, HP.
    case "MMO":
      return {
        ...createEmptyDesign(),
        perspective: "top-down or isometric",
        multiplayerModel: "MMO with a server",
        levels: [{ name: "World", areas: [{ name: "Area 1", subareas: [] }] }],
        entities: [
          {
            id: "player",
            name: "Player",
            description: "The main character",
            visualHints: [],
            animations: [],
            soundEffects: [],
            mechanics: { HP: 100 }
          }
        ],
        globalSystems: ["HP"],
        progressionAndEconomy: "Explore, interact, collect items",
        winLoseAndSaveRules: "Complete quests",
        storyAndWorldSetting: "An MMO game",
        scopeAndMilestones: "Persistent world"
      };
    
    default:
      throw new Error(`Preset "${name}" not found`);
  }
}

=== END src/model/presets.ts ===

=== TYPESCRIPT ERRORS IN src/model/presets.ts ===
(none reported)
=== END ERRORS ===

Task for src/model/presets.ts:
Rewrite src/model/presets.ts so every preset is a rich, believable starting point for its genre. Today most fields are empty or one word.

Keep exactly: `export const presetNames`, `export function createPreset(name: string): DesignDocument`, the 13 names in the same order, "Blank" returning createEmptyDesign(), and the throw for an unknown name.

Structure (keep the file compact, it must fit in one answer):
- Import { DesignDocument, Entity, VisualType, createEmptyDesign } from "./designDocument".
- Add a small non-exported helper:
  function entity(id: string, name: string, visualType: VisualType, description: string, details: { visualHints?: string[]; animations?: string[]; soundEffects?: string[]; mechanics?: { [key: string]: string | number }; parentId?: string } = {}): Entity
  It returns { id, name, description, visualType, visualHints: details.visualHints ?? [], animations: details.animations ?? [], soundEffects: details.soundEffects ?? [], mechanics: details.mechanics ?? {}, ...(details.parentId ? { parentId: details.parentId } : {}) }.
- Each preset is `return { ...createEmptyDesign(), field: value, ... };`. Write short arrays on one line.

Fill these fields in EVERY preset except Blank:
- name: leave "" (the user names the game). pitch: leave "" (it is specific to the user's game). engine: leave "".
- coreLoop: one sentence describing the moment-to-moment loop of the genre.
- designPillars: 3 short pillars.
- genre, audience, tone, perspective, controls: one short sentence or phrase each. Controls name keyboard/mouse, gamepad or touch input.
- multiplayerModel: EXACTLY one of "Singleplayer", "Singleplayer, prepared for possible multiplayer later", "Session-based multiplayer", "MMO with a server".
- ui: { menus: 3 to 5 menus (for example "Main menu", "Pause menu", "Settings"), hud: 2 to 5 HUD elements }.
- levels: 2 or 3 levels (an open-world game: 1 level), each with 1 to 3 areas ({ name, subareas: [] }); give each level a `music` description such as "Upbeat chiptune with a fast tempo". At most one area per preset may have its own music.
- entities: 3 to 6 entities made with entity(...). Ids are lowercase with dashes and unique within the preset. Use a parent where it helps: for example a base "enemy" entity with the shared mechanics, and children with parentId: "enemy" that only list what differs. A parentId must be the id of an entity listed BEFORE it in the same preset. Each entity gets a one or two sentence description, 2 or 3 visual hints, 2 to 4 animations, 1 to 3 sound effects and 1 to 4 mechanics (numbers as numbers, for example { HP: 100, speed: 5 }).
- visualType of every entity: EXACTLY one of "3D", "2D sprite (image to video)", "2D sprite (base character and posing)", "Vector", "Skeletal sprite". Use "3D" for third-person, first-person and isometric 3D games; a 2D sprite type for side-on and top-down 2D games; "Vector" for minimal puzzle or idle games.
- globalSystems: 2 to 4 items. progressionAndEconomy, winLoseAndSaveRules, storyAndWorldSetting, scopeAndMilestones: one or two sentences each. The story is a generic example setting for the genre.

Follow the README description of each preset (perspective, multiplayer model, systems, entities):
- Platformer: side-on, Singleplayer, levels with music per level, HP and lives.
- Action RPG: third-person or isometric, Singleplayer, global systems stats, loot and progression.
- Roguelike: procedurally generated levels, Singleplayer, permadeath as the lose rule.
- Survival crafting: open world with a single level, crafting and needs (hunger, warmth) as global systems.
- Puzzle: Singleplayer, level-based, minimal entities (3).
- Infinite runner: side-on or behind-the-character, Singleplayer, endless procedurally generated track, lane-based swipe or tap controls, score and progression; entities runner, obstacles, collectibles, power-ups.
- Narrative adventure: story-led, branching structure, entities are mostly characters.
- Top-down shooter: top-down, "Singleplayer, prepared for possible multiplayer later" (session-based multiplayer is optional).
- Strategy: top-down or isometric, unit entities, progression and economy.
- Idle or clicker: Singleplayer, progression and economy as the core loop.
- Multiplayer arena: "Session-based multiplayer", character entities, a win condition per match.
- MMO: "MMO with a server", persistent world, global systems, progression and economy.

No text value may start with "#". Keep the file's top comment and give the helper a plain-English comment. Return the complete file.

Change only what the task asks, plus the comments required by the house rules. Return the complete file(s).
