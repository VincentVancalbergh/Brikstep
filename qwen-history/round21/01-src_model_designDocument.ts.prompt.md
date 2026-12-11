House rules for Brikstep (a VS Code extension written in TypeScript):
- Keep every existing `export` keyword. Anything another file imports must be exported.
- Tests live in src/test/ and import siblings with paths like "../storage" and "../model/designDocument" (never "../src/...").
- Tests use only: import { describe, it, beforeEach, afterEach } from "node:test"; import * as assert from "node:assert/strict";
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
src/export.ts:
  export function exportMarkdown(doc: DesignDocument): string
src/extension.ts:
  export function activate(context: vscode.ExtensionContext)
  export function deactivate() {}
src/storage.ts:
  export interface DesignFile
  export function parseDesign(json: string): DesignFile
  export function serializeDesign(designFile: DesignFile): string
  export async function loadDesignFile(filePath: string): Promise<DesignFile>
  export async function saveDesignFile(filePath: string, designFile: DesignFile): Promise<void>
src/ai/operations.ts:
  export interface Backend
  export class OllamaBackend implements Backend
  export class HostedBackend implements Backend
  export interface OperationRegistry
  export const operationRegistry: OperationRegistry =
src/model/designDocument.ts:
  export interface DesignDocument
  export interface Level
  export interface Area
  export interface Entity
  export function createEmptyDesign(): DesignDocument
  export function addEntity(doc: DesignDocument, entity: Entity): void
  export function reParentEntity(doc: DesignDocument, id: string, newParentId: string | undefined): void
  export function entityChain(doc: DesignDocument, id: string): Entity[]
  export function addLevel(doc: DesignDocument, name: string): Level
  export function addArea(doc: DesignDocument, parentPath: number[], name: string): Area
  export function setMusic(doc: DesignDocument, path: number[], music: string | undefined): void
  export function removeLevelNode(doc: DesignDocument, path: number[]): void
  export function effectiveMusic(doc: DesignDocument, path: number[]): string | undefined
  export function updateEntity(doc: DesignDocument, id: string, changes: Partial<Omit<Entity, 'id' | 'parentId'>>): void
  export function removeEntity(doc: DesignDocument, id: string): void
  export function childEntities(doc: DesignDocument, parentId?: string): Entity[]
  export function effectiveMechanics(doc: DesignDocument, id: string): { [key: string]: any }
src/model/presets.ts:
  export const presetNames = (): string[] =>
  export function createPreset(name: string): DesignDocument
src/ui/panelHtml.ts:
  export function panelHtml(nonce: string): string
=== END API SUMMARY ===



=== CURRENT src/model/designDocument.ts ===
/**
 * This file defines the data structures used in the design document,
 * including the main DesignDocument interface and related interfaces for
 * levels, areas, and entities. It also provides utility functions to
 * create an empty design, add entities, re-parent entities, and retrieve
 * the entity chain.
 */

export interface DesignDocument {
  name: string;
  pitch: string;
  coreLoop: string;
  designPillars: string[];
  genre: string;
  audience: string;
  tone: string;
  perspective: string;
  controls: string;
  engine: string;
  multiplayerModel: string;
  levels: Level[];
  entities: Entity[];
  globalSystems: string[];
  progressionAndEconomy: string; // Changed from string[] to string
  winLoseAndSaveRules: string; // Changed from string[] to string
  storyAndWorldSetting: string; // Changed from string[] to string
  scopeAndMilestones: string; // Changed from string[] to string
}

export interface Level {
  name: string;
  music?: string;
  areas: Area[];
}

export interface Area {
  name: string;
  music?: string;
  subareas: Area[];
}

export interface Entity {
  id: string;
  name: string;
  description: string;
  visualHints: string[];
  animations: string[];
  soundEffects: string[];
  mechanics: { [key: string]: any };
  parentId?: string;
}

/**
 * Creates an empty design document with all fields initialized.
 * @returns A new DesignDocument instance with default values.
 */
export function createEmptyDesign(): DesignDocument {
  return {
    name: "",
    pitch: "",
    coreLoop: "",
    designPillars: [],
    genre: "",
    audience: "",
    tone: "",
    perspective: "",
    controls: "",
    engine: "",
    multiplayerModel: "",
    levels: [],
    entities: [],
    globalSystems: [],
    progressionAndEconomy: "",
    winLoseAndSaveRules: "",
    storyAndWorldSetting: "",
    scopeAndMilestones: "",
  };
}

/**
 * Adds an entity to the design document.
 * @param doc - The design document to add the entity to.
 * @param entity - The entity to add.
 */
export function addEntity(doc: DesignDocument, entity: Entity): void {
  doc.entities.push(entity);
}

/**
 * Re-parents an entity to a new parent entity or moves it to the top level.
 * @param doc - The design document containing the entities.
 * @param id - The ID of the entity to re-parent.
 * @param newParentId - The ID of the new parent entity, or undefined to move to the top level.
 * @throws Will throw an error if the entity or new parent entity is not found,
 *         or if re-parenting would create a cycle.
 */
export function reParentEntity(doc: DesignDocument, id: string, newParentId: string | undefined): void {
  const entity = doc.entities.find(e => e.id === id);
  const newParent = newParentId ? doc.entities.find(e => e.id === newParentId) : undefined;

  if (!entity) {
    throw new Error(`Entity with id ${id} not found`);
  }

  if (newParentId && !newParent) {
    throw new Error(`New parent entity with id ${newParentId} not found`);
  }

  if (isCycle(doc, entity, newParentId)) {
    throw new Error(`Re-parenting would create a cycle`);
  }

  if (newParentId) {
    entity.parentId = newParentId;
  } else {
    delete entity.parentId;
  }
}

/**
 * Checks if re-parenting an entity would create a cycle.
 * @param doc - The design document containing the entities.
 * @param entity - The entity being re-parented.
 * @param newParentId - The ID of the new parent entity.
 * @returns True if re-parenting would create a cycle, false otherwise.
 */
function isCycle(doc: DesignDocument, entity: Entity, newParentId: string): boolean {
  let currentId: string | undefined = newParentId; // Declare currentId as string | undefined
  while (currentId) {
    if (currentId === entity.id) {
      return true;
    }
    const parent = doc.entities.find(e => e.id === currentId);
    currentId = parent?.parentId;
  }
  return false;
}

/**
 * Retrieves the chain of entities from the root to the specified entity.
 * @param doc - The design document containing the entities.
 * @param id - The ID of the entity to retrieve the chain for.
 * @returns An array of entities representing the chain from root to the specified entity.
 * @throws Will throw an error if an entity in the chain is not found.
 */
export function entityChain(doc: DesignDocument, id: string): Entity[] {
  const chain: Entity[] = [];
  let currentId: string | undefined = id; // Declare currentId as string | undefined
  while (currentId) {
    const entity = doc.entities.find(e => e.id === currentId);
    if (!entity) {
      throw new Error(`Entity with id ${currentId} not found`);
    }
    chain.unshift(entity);
    currentId = entity.parentId;
  }
  return chain;
}

/**
 * Adds a level to the design document.
 * @param doc - The design document to add the level to.
 * @param name - The name of the level.
 * @returns The newly added Level.
 */
export function addLevel(doc: DesignDocument, name: string): Level {
  const level: Level = { name, areas: [] };
  doc.levels.push(level);
  return level;
}

// Level tree helper functions

/**
 * Returns the list of nodes from the level down to the node at path.
 * @param doc - The design document containing the levels and areas.
 * @param path - The path to the node, where the first element is the level index.
 * @returns An array of nodes from the level down to the node at path.
 * @throws Will throw an error if path is empty or any index is missing.
 */
function nodesAlongPath(doc: DesignDocument, path: number[]): (Level | Area)[] {
  if (path.length === 0) {
    throw new Error('Unknown path');
  }

  const levelIndex = path[0];
  const level = doc.levels[levelIndex];

  if (!level) {
    throw new Error('Unknown path');
  }

  const nodes: (Level | Area)[] = [level];
  let currentNode: Level | Area = level; // Declare currentNode with explicit union type

  for (let i = 1; i < path.length; i++) {
    const index = path[i];
    const children = childrenOf(currentNode);
    if (!children[index]) {
      throw new Error('Unknown path');
    }
    currentNode = children[index];
    nodes.push(currentNode);
  }

  return nodes;
}

/**
 * Returns the children of a node, either areas or subareas.
 * @param node - The node to get the children of.
 * @returns An array of children.
 */
function childrenOf(node: Level | Area): Area[] {
  return 'areas' in node ? node.areas : node.subareas;
}

/**
 * Adds an area to the design document at the specified path.
 * @param doc - The design document to add the area to.
 * @param parentPath - The path to the parent level or area.
 * @param name - The name of the area.
 * @returns The newly added Area.
 * @throws Will throw an error if the path is invalid or empty.
 */
export function addArea(doc: DesignDocument, parentPath: number[], name: string): Area {
  const node = nodesAlongPath(doc, parentPath).pop() as Level | Area;
  const area: Area = { name, subareas: [] };
  childrenOf(node).push(area);
  return area;
}

/**
 * Sets the music for a level or area at the specified path.
 * @param doc - The design document to set the music in.
 * @param path - The path to the level or area.
 * @param music - The music to set, or undefined to clear it.
 * @throws Will throw an error if the path is invalid.
 */
export function setMusic(doc: DesignDocument, path: number[], music: string | undefined): void {
  const node = nodesAlongPath(doc, path).pop() as Level | Area;
  if (music) {
    node.music = music;
  } else {
    delete node.music;
  }
}

/**
 * Removes a level or area at the specified path.
 * @param doc - The design document to remove the level or area from.
 * @param path - The path to the level or area.
 * @throws Will throw an error if the path is invalid.
 */
export function removeLevelNode(doc: DesignDocument, path: number[]): void {
  if (path.length === 1) {
    const levelIndex = path[0];
    if (doc.levels[levelIndex]) {
      doc.levels.splice(levelIndex, 1);
    } else {
      throw new Error('Unknown path');
    }
    return;
  }

  const parentNodes = nodesAlongPath(doc, path.slice(0, -1));
  const parent = parentNodes.pop() as Level | Area;
  const lastIndex = path[path.length - 1];
  const children = childrenOf(parent);
  if (children[lastIndex]) {
    children.splice(lastIndex, 1);
  } else {
    throw new Error('Unknown path');
  }
}

/**
 * Retrieves the effective music for a level or area at the specified path.
 * @param doc - The design document to get the music from.
 * @param path - The path to the level or area.
 * @returns The music that plays at the path, or undefined if none is set.
 * @throws Will throw an error if the path is invalid.
 */
export function effectiveMusic(doc: DesignDocument, path: number[]): string | undefined {
  const nodes = nodesAlongPath(doc, path);
  for (let i = nodes.length - 1; i >= 0; i--) {
    if (nodes[i].music) {
      return nodes[i].music;
    }
  }
  return undefined;
}

// Entity tree helper functions

/**
 * Updates an entity in the design document.
 * @param doc - The design document to update the entity in.
 * @param id - The ID of the entity to update.
 * @param changes - The changes to apply to the entity.
 * @throws Will throw an error if the entity is not found.
 */
export function updateEntity(doc: DesignDocument, id: string, changes: Partial<Omit<Entity, 'id' | 'parentId'>>): void {
  const entity = doc.entities.find(e => e.id === id);

  if (!entity) {
    throw new Error(`Entity with id ${id} not found`);
  }

  Object.assign(entity, changes);
}

/**
 * Removes an entity from the design document and moves its children up.
 * @param doc - The design document to remove the entity from.
 * @param id - The ID of the entity to remove.
 * @throws Will throw an error if the entity is not found.
 */
export function removeEntity(doc: DesignDocument, id: string): void {
  const entityIndex = doc.entities.findIndex(e => e.id === id);

  if (entityIndex === -1) {
    throw new Error(`Entity with id ${id} not found`);
  }

  const entity = doc.entities[entityIndex];
  const parent = doc.entities.find(e => e.id === entity.parentId);

  if (parent) {
    parent.mechanics = { ...parent.mechanics, ...entity.mechanics };
  }

  doc.entities.splice(entityIndex, 1);

  for (const child of doc.entities) {
    if (child.parentId === id) {
      child.parentId = entity.parentId;
    }
  }
}

/**
 * Retrieves the child entities of a given parent.
 * @param doc - The design document to get the child entities from.
 * @param parentId - The ID of the parent entity, or undefined for top-level entities.
 * @returns An array of child entities.
 */
export function childEntities(doc: DesignDocument, parentId?: string): Entity[] {
  return doc.entities.filter(e => e.parentId === parentId);
}

/**
 * Retrieves the effective mechanics for an entity, merging from the root to the entity.
 * @param doc - The design document to get the mechanics from.
 * @param id - The ID of the entity to get the mechanics for.
 * @returns The effective mechanics for the entity.
 * @throws Will throw an error if the entity is not found.
 */
export function effectiveMechanics(doc: DesignDocument, id: string): { [key: string]: any } {
  const chain = entityChain(doc, id);
  const effectiveMechanics: { [key: string]: any } = {};

  for (const entity of chain) {
    Object.assign(effectiveMechanics, entity.mechanics);
  }

  return effectiveMechanics;
}

=== END src/model/designDocument.ts ===

=== TYPESCRIPT ERRORS IN src/model/designDocument.ts ===
src/model/designDocument.ts(109,28): error TS2345: Argument of type 'string | undefined' is not assignable to parameter of type 'string'.
=== END ERRORS ===

Task for src/model/designDocument.ts:
One fix, keep everything else: in reParentEntity, only run the cycle check when a new parent is given. Change `if (isCycle(doc, entity, newParentId))` to `if (newParentId && isCycle(doc, entity, newParentId))`, and add a short comment that moving to the top level can never create a cycle.

Change only what the task asks, plus the comments required by the house rules. Return the complete file(s).
