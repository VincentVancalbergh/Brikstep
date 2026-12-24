/**
 * This file defines the data structures of the game design document (GDD):
 * the main DesignDocument interface and the levels and entities inside it.
 * It also provides helper functions to create an empty design and to change the
 * level and entity trees.
 *
 * Levels and entities are both trees, stored the same way: a flat list where each item names its
 * parent (see src/model/tree.ts). A level can hold other levels to any depth, so a world can be
 * split into continents, countries, cities, streets, houses, floors and rooms. Children inherit
 * from their parents: an entity its parent's mechanics, a level its parent's music and properties.
 *
 * The GDD is stored on disk as a Markdown file (see src/gdd/markdown.ts, which
 * converts between that file and these objects). The objects here are the
 * in-memory form the UI works with.
 */

import { DropPosition, TreeItem, chainOf, childrenOf, depthFirst, isPlaceholderId, moveItem, removeItem, renameId, uniqueId, wouldLoop } from './tree';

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
  /** The game's user interface, as a tree: menus, screens, HUD parts and what is inside them. */
  ui: UiElement[];
  levels: Level[];
  entities: Entity[];
  /** Things that happen in the game and that quests (and later other parts) react to. */
  events: GameEvent[];
  /** The questchains, each followed by its quests (a quest's parentId is its questchain). */
  quests: Quest[];
  globalSystems: string[];
  progressionAndEconomy: string; // Changed from string[] to string
  winLoseAndSaveRules: string; // Changed from string[] to string
  storyAndWorldSetting: string; // Changed from string[] to string
  scopeAndMilestones: string; // Changed from string[] to string
  /**
   * Sections of the Markdown file whose headings Brikstep does not know.
   * They are kept as raw text and written back unchanged, so manual additions are never lost.
   */
  extraSections?: string[];
}

/**
 * A level, or a group of levels, or a part of a level: they are all the same thing, a node in the
 * level tree. Grouping is done by putting levels inside another one (parentId).
 */
export interface Level {
  id: string;
  name: string;
  /** The ID of the level this one is part of; none for the top of the tree. */
  parentId?: string;
  /** What this node is, in the maker's own words, for example "Continent", "City" or "Room". */
  kind?: string;
  /** The music that plays here; when empty, the music of the nearest parent with music plays. */
  music?: string;
  description?: string;
  /** Facts about this place, such as "Climate: cold". Children inherit them, like entity mechanics. */
  properties?: { [key: string]: string | number };
  /** Files made for this level, linked by the user (see LinkedFile). */
  files?: LinkedFile[];
}

/**
 * One part of the game's user interface: a menu, a screen, a HUD element, a button, a panel...
 * Like levels, UI elements form a tree (parentId): a menu holds its buttons, the HUD its widgets.
 * Each one is a thing that can be designed and generated on its own.
 */
export interface UiElement {
  id: string;
  name: string;
  parentId?: string;
  /** What it is, in the maker's own words, for example "Menu", "HUD element" or "Button". */
  kind?: string;
  description?: string;
  /** How it looks, for generating its art. */
  visualHints?: string[];
  /** Facts about it, such as "Position: top left". Children inherit them. */
  properties?: { [key: string]: string | number };
  /** Files made for this UI element, linked by the user (see LinkedFile). */
  files?: LinkedFile[];
}

/**
 * A file that belongs to a UI element, level or entity, such as a concept image or a model made
 * before the project used Brikstep. The user links it in the item's detail card.
 */
export interface LinkedFile {
  /** A short name for the user, for example "Front view". May be empty. */
  name: string;
  /** What the file is, usually one of the FILE_TYPES (any other text is allowed). May be empty. */
  type: string;
  /**
   * Where the file is: relative to the design document's folder, with forward slashes (for
   * example "assets/slime/concept.png"), or a full path when it is on another drive. May be empty
   * while the user has not chosen the file yet.
   */
  path: string;
}

/** What the Sound Effects workflow made for one of an entity's sound effects. */
export interface GeneratedSound {
  /** The sound effect it is for, as in the entity's Sound effects list. */
  name: string;
  /** The description of the sound that the audio model gets. */
  prompt?: string;
  /** How long the sound should last. */
  seconds?: number;
  /** The generated sounds, as paths; the chosen one is used. */
  files: Choice[];
}

/** The file types the generation workflows use, offered as suggestions in the Files lists. */
export const FILE_TYPES = {
  all: ['Prompt', 'Concept', 'Cropped Concept'],
  entity3d: ['T-Pose', 'Very High-Poly Model', 'High-Poly Model', 'Low-Poly Model', 'Texture', 'Normal Map'],
  entity2d: ['Base Sprite', 'End Sprite', 'Sprite Sheet'],
  level: ['Level File', 'Material', 'Music'],
  ui: ['Game-Ready Art'],
  /** The single-layer mesh the "3D to cloth" workflow makes from a Cloth entity's model. */
  cloth: ['Cloth Mesh'],
} as const;

/**
 * The file types to suggest for an item: those every item has, then those of its kind. An entity
 * whose type is not chosen yet, or a grouping entity (None), gets both the 3D and the 2D types.
 */
export function fileTypesFor(tree: 'ui' | 'levels' | 'entities', visualType?: string): string[] {
  const own: readonly string[][] = tree === 'ui' ? [[...FILE_TYPES.ui]]
    : tree === 'levels' ? [[...FILE_TYPES.level]]
    : visualType === 'Cloth' ? [[...FILE_TYPES.entity3d], [...FILE_TYPES.cloth]]
    : isMeshType(visualType) ? [[...FILE_TYPES.entity3d]]
    : visualType && visualType !== NO_VISUAL ? [[...FILE_TYPES.entity2d]]
    : [[...FILE_TYPES.entity3d], [...FILE_TYPES.entity2d]];
  return [...FILE_TYPES.all, ...own.flat()];
}

/**
 * Builds a UI tree from two plain lists, as older documents and the presets have them: a "Menus"
 * element holding one element per menu, and a "HUD" element holding one per HUD part.
 */
export function uiFromLists(menus: string[], hud: string[]): UiElement[] {
  const elements: UiElement[] = [];
  const group = (name: 'Menus' | 'HUD', items: string[], kind: string) => {
    if (items.length === 0) { return; }
    const parent: UiElement = { id: uniqueId(elements, slug(name)), name, kind: name };
    elements.push(parent);
    for (const item of items) { elements.push({ id: uniqueId(elements, slug(item)), name: item, parentId: parent.id, kind }); }
  };
  group('Menus', menus, 'Menu');
  group('HUD', hud, 'HUD element');
  return elements;
}

/** The UI element fields the Game Design tab can change. */
export type UiChanges = Partial<Omit<UiElement, 'id' | 'parentId'>>;

/** Adds a UI element (at the top, or inside `parentId`) with an ID made from its name. */
export function addUiElement(doc: DesignDocument, name: string, parentId?: string): UiElement {
  if (parentId && !doc.ui.some(u => u.id === parentId)) { throw new Error(`UI element with id ${parentId} not found`); }
  const element: UiElement = { id: uniqueId(doc.ui, slug(name)), name };
  if (parentId) { element.parentId = parentId; }
  doc.ui.push(element);
  reorder(doc.ui);
  return element;
}

/** Changes the fields of a UI element. An empty text, list or properties list removes the field. */
export function updateUiElement(doc: DesignDocument, id: string, changes: UiChanges): void {
  const element = doc.ui.find(u => u.id === id);
  if (!element) { throw new Error(`UI element with id ${id} not found`); }
  applyChanges(element, changes);
}

/** Removes a UI element; the elements inside it move up to its parent. */
export function removeUiElement(doc: DesignDocument, id: string): void {
  removeItem(doc.ui, id);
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
  /** How the entity is drawn in the game; decides which asset pipeline applies. */
  visualType?: VisualType;
  /** Results of the concept art pipeline for this entity, once it has run. */
  conceptArt?: ConceptArtState;
  /** The 3D models made for this entity by the 3D Entities workflow, as paths; the chosen one is used. */
  models?: Choice[];
  /** The sounds made for this entity's sound effects by the Sound Effects workflow. */
  sounds?: GeneratedSound[];
  /** Files made for this entity, linked by the user (see LinkedFile). */
  files?: LinkedFile[];
}

/** Something that happens in the game, such as "Wolf king dies". Quests refer to it by its ID. */
export interface GameEvent {
  id: string;
  name: string;
  /** Events can be grouped by putting them inside another one. */
  parentId?: string;
  /** What makes it happen, in the maker's own words, for example "Entity dies: Wolf king". */
  trigger?: string;
}

/** Suggested beginnings for an event's trigger; any other text works too. */
export const EVENT_TRIGGERS = [
  'Entity dies: ', 'Item obtained: ', 'Quest completed: ', 'Player logs in', 'Talking to: ', 'Area discovered: ',
];

/**
 * A questchain, or a quest inside one. Both are in the same list: an item without a parentId is a
 * questchain, which has only a name; an item with one is a quest of that questchain. Quests are
 * always directly inside a questchain, and their order in the list is their order in the chain.
 */
export interface Quest {
  id: string;
  name: string;
  parentId?: string;
  /** The ID of the event that makes the quest available (or a description, when there is no event for it yet). */
  availableOn?: string;
  /** How the player is offered the quest, for example "Added to an entity's dialog: Old miner". */
  presentedBy?: string;
  /** The ID of the event that ends the quest. The next quest can be available on the same event. */
  endsOn?: string;
  startText?: string;
  progressionText?: string;
  objectives?: string[];
  completionText?: string;
  /** What events set off during the quest, one per item, as "event-id: what happens". An event can appear more than once. */
  eventEffects?: string[];
  /** What the player gets, such as "XP: 100", "Items: Wolf pelt" or "Currency: 50 gold". */
  rewards?: { [key: string]: string | number };
}

/** Suggested ways to present a quest; any other text works too. */
export const QUEST_PRESENTATIONS = ["Added to an entity's dialog: ", 'Popped up', 'Added to the quest log immediately'];

/** The visual types an entity can have (see the README's Entities list). */
export const VISUAL_TYPES = [
  'None',
  '3D',
  'Composite 3D',
  'Cloth',
  '2D sprite (image to video)',
  '2D sprite (base character and posing)',
  'Vector',
  'Skeletal sprite',
] as const;

/**
 * "None" is for entities that are never generated: grouping entries in the entity tree (such as
 * "Enemies") that only hold what the entities inside them share.
 */
export const NO_VISUAL = 'None';

/** True for an entity that is generated (its type is not None). */
export function isGenerated(entity: { visualType?: string }): boolean {
  return entity.visualType !== NO_VISUAL;
}

/**
 * The 3D types. "3D" is one mesh; when it has 3D entities inside it, those are its parts and its
 * final mesh is the parts merged into one. "Composite 3D" is several meshes (its parts) that stay
 * separate and are attached to each other in the engine. "Cloth" is a single-layer mesh that the
 * engine simulates as cloth.
 */
export const MESH_TYPES = ['3D', 'Composite 3D', 'Cloth'] as const;

/** True for the 3D types (see MESH_TYPES). */
export function isMeshType(visualType?: string): boolean {
  return (MESH_TYPES as readonly string[]).includes(visualType ?? '');
}

/**
 * The parts of a 3D or Composite 3D entity: the entities directly inside it that have a 3D type,
 * in their order in the tree. The order decides how the skeletons are attached: the first part
 * carries the base skeleton, and each next part is attached to the skeleton built so far. Other
 * entities (and entities inside a Cloth or a 2D entity) are not parts but kinds of their parent.
 */
export function meshParts(doc: DesignDocument, entity: Entity): Entity[] {
  if (entity.visualType !== '3D' && entity.visualType !== 'Composite 3D') { return []; }
  return doc.entities.filter(e => e.parentId === entity.id && isMeshType(e.visualType));
}

/** The entity whose mesh this entity is a part of, if any (see meshParts). */
export function assemblyOf(doc: DesignDocument, entity: Entity): Entity | undefined {
  const parent = entity.parentId ? doc.entities.find(e => e.id === entity.parentId) : undefined;
  return parent && meshParts(doc, parent).includes(entity) ? parent : undefined;
}

/** One of the VISUAL_TYPES. `typeof VISUAL_TYPES[number]` means "any value in that list". */
export type VisualType = typeof VISUAL_TYPES[number];

/**
 * One generated option in a pipeline step, such as a prompt or an image.
 * For images, value is the file path relative to the GDD file's folder.
 * chosen marks the option the user picked to continue with (at most one per list).
 */
export interface Choice {
  value: string;
  chosen: boolean;
}

/** A rectangle in pixels, used to crop the chosen concept image to the figure. */
export interface CropArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Everything the concept art pipeline has produced for one entity. */
export interface ConceptArtState {
  /** The prompt the user typed or edited. When there is one, it is used instead of the chosen option. */
  prompt?: string;
  prompts: Choice[];
  conceptImages: Choice[];
  crop?: CropArea;
  tPoses: Choice[];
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
    ui: [],
    levels: [],
    entities: [],
    events: [],
    quests: [],
    globalSystems: [],
    progressionAndEconomy: "",
    winLoseAndSaveRules: "",
    storyAndWorldSetting: "",
    scopeAndMilestones: "",
  };
}

/**
 * Adds an entity to the design document, at the end of its parent's children.
 */
export function addEntity(doc: DesignDocument, entity: Entity): void {
  doc.entities.push(entity);
  reorder(doc.entities);
}

/**
 * Adds a level (at the top, or inside `parentId`) with an ID made from its name.
 * @returns The newly added Level.
 */
export function addLevel(doc: DesignDocument, name: string, parentId?: string): Level {
  if (parentId && !doc.levels.some(l => l.id === parentId)) { throw new Error(`Level with id ${parentId} not found`); }
  const level: Level = { id: uniqueId(doc.levels, slug(name)), name };
  if (parentId) { level.parentId = parentId; }
  doc.levels.push(level);
  reorder(doc.levels);
  return level;
}

/** The level and entity fields the Game Design tab can change. */
export type LevelChanges = Partial<Omit<Level, 'id' | 'parentId'>>;

/** Changes the fields of a level. An empty text or an empty properties list removes the field. */
export function updateLevel(doc: DesignDocument, id: string, changes: LevelChanges): void {
  const level = doc.levels.find(l => l.id === id);
  if (!level) { throw new Error(`Level with id ${id} not found`); }
  applyChanges(level, changes);
}

/** Adds an event (at the top, or inside `parentId`) with an ID made from its name. */
export function addEvent(doc: DesignDocument, name: string, parentId?: string): GameEvent {
  if (parentId && !doc.events.some(e => e.id === parentId)) { throw new Error(`Event with id ${parentId} not found`); }
  const event: GameEvent = { id: uniqueId(doc.events, slug(name)), name };
  if (parentId) { event.parentId = parentId; }
  doc.events.push(event);
  reorder(doc.events);
  return event;
}

/** The event fields the Game Design tab can change. */
export type EventChanges = Partial<Omit<GameEvent, 'id' | 'parentId'>>;

/** Changes the fields of an event. An empty text removes the field. */
export function updateEvent(doc: DesignDocument, id: string, changes: EventChanges): void {
  const event = doc.events.find(e => e.id === id);
  if (!event) { throw new Error(`Event with id ${id} not found`); }
  applyChanges(event, changes);
}

/** Removes an event; the events inside it move up. Quests that name it keep doing so, and their card says it is missing. */
export function removeEvent(doc: DesignDocument, id: string): void {
  removeItem(doc.events, id);
}

/** Adds a questchain, or (with the ID of a questchain) a quest at its end. */
export function addQuest(doc: DesignDocument, name: string, chainId?: string): Quest {
  if (chainId && !doc.quests.some(q => q.id === chainId && !q.parentId)) { throw new Error(`Questchain with id ${chainId} not found`); }
  const quest: Quest = { id: uniqueId(doc.quests, slug(name)), name };
  if (chainId) { quest.parentId = chainId; }
  doc.quests.push(quest);
  reorder(doc.quests);
  return quest;
}

/** The quest fields the Game Design tab can change. A questchain only has a name. */
export type QuestChanges = Partial<Omit<Quest, 'id' | 'parentId'>>;

/** Changes the fields of a quest or the name of a questchain. An empty text, list or rewards list removes the field. */
export function updateQuest(doc: DesignDocument, id: string, changes: QuestChanges): void {
  const quest = doc.quests.find(q => q.id === id);
  if (!quest) { throw new Error(`Quest with id ${id} not found`); }
  if (!quest.parentId && Object.keys(changes).some(k => k !== 'name')) { throw new Error('A questchain only has a name; the other fields belong to its quests.'); }
  applyChanges(quest, changes);
}

/** Removes a quest, or a questchain with all its quests (a quest cannot exist outside a questchain). */
export function removeQuest(doc: DesignDocument, id: string): void {
  if (!doc.quests.some(q => q.id === id)) { throw new Error(`Quest with id ${id} not found`); }
  doc.quests = doc.quests.filter(q => q.id !== id && q.parentId !== id);
}

/**
 * Moves an item in one of the trees (see moveItem). In the questchains, a questchain stays at the
 * top and a quest stays directly inside a questchain (it may move to another one).
 * @throws when the move is not allowed; the document is then unchanged.
 */
export function moveInTree(doc: DesignDocument, tree: TreeKey, id: string, targetId: string | undefined, position: DropPosition): void {
  if (tree !== 'quests') { moveItem(treeItems(doc, tree), id, targetId, position); return; }
  const moved = structuredClone(doc.quests);
  const wasChain = !moved.find(q => q.id === id)?.parentId;
  moveItem(moved, id, targetId, position);
  const parentId = moved.find(q => q.id === id)!.parentId;
  if (wasChain && parentId) { throw new Error('A questchain cannot be put inside another one.'); }
  if (!wasChain && !parentId) { throw new Error('A quest must be inside a questchain.'); }
  if (moved.find(q => q.id === parentId)?.parentId) { throw new Error('A quest cannot be put inside another quest, only inside a questchain.'); }
  doc.quests = moved;
}

/**
 * Makes the quests follow events whose IDs changed. `newIds` maps old event IDs to new ones; all
 * are replaced in one go, so two events can also swap IDs.
 */
export function followEventIds(quests: Quest[], newIds: Map<string, string>): void {
  for (const quest of quests) {
    if (quest.availableOn) { quest.availableOn = newIds.get(quest.availableOn) ?? quest.availableOn; }
    if (quest.endsOn) { quest.endsOn = newIds.get(quest.endsOn) ?? quest.endsOn; }
    quest.eventEffects = quest.eventEffects?.map(effect => {
      const id = effectEvent(effect);
      return id !== undefined && newIds.has(id) ? newIds.get(id)! + effect.slice(effect.indexOf(':')) : effect;
    });
    if (!quest.eventEffects) { delete quest.eventEffects; }
  }
}

/** The event an event effect starts with: "wolf-king-dies: play the howl" -> "wolf-king-dies". */
function effectEvent(effect: string): string | undefined {
  const colon = effect.indexOf(':');
  return colon > 0 ? effect.slice(0, colon).trim() : undefined;
}

/** The events a quest refers to, each once, in the order of the event list. Names without an event are left out. */
export function eventsOfQuest(doc: DesignDocument, quest: Quest): GameEvent[] {
  const ids = [quest.availableOn, quest.endsOn, ...(quest.eventEffects ?? []).map(effectEvent)];
  return doc.events.filter(e => ids.includes(e.id));
}

/** Writes changes into a level, UI element, event or quest; empty values remove the field, an empty name becomes "Unnamed". */
function applyChanges(item: { name: string }, changes: object): void {
  for (const [key, value] of Object.entries(changes)) {
    const empty = value === undefined || (typeof value === 'string' && !value.trim())
      || (Array.isArray(value) && value.length === 0)
      || (typeof value === 'object' && value !== null && !Array.isArray(value) && Object.keys(value).length === 0);
    if (key === 'name') {
      item.name = String(value ?? '').trim() || 'Unnamed';
    } else if (empty) {
      delete (item as any)[key];
    } else {
      (item as any)[key] = typeof value === 'string' ? value.trim() : value;
    }
  }
}

/** Removes a level; the levels inside it move up to its parent. */
export function removeLevel(doc: DesignDocument, id: string): void {
  removeItem(doc.levels, id);
}

/** The music that plays in a level: its own, or that of the nearest parent that has music. */
export function effectiveMusic(doc: DesignDocument, id: string): string | undefined {
  return chainOf(doc.levels, id).reverse().find(l => l.music)?.music;
}

/** The properties of a level with those of its parents; the nearest one wins when names repeat. */
export function effectiveProperties(doc: DesignDocument, id: string): { [key: string]: string | number } {
  const result: { [key: string]: string | number } = {};
  for (const level of chainOf(doc.levels, id)) { Object.assign(result, level.properties ?? {}); }
  return result;
}

/**
 * Re-parents an entity to a new parent entity or moves it to the top level (as its last child).
 * @throws when the entity or parent is not found, or the move would create a cycle.
 */
export function reParentEntity(doc: DesignDocument, id: string, newParentId: string | undefined): void {
  if (!doc.entities.some(e => e.id === id)) { throw new Error(`Entity with id ${id} not found`); }
  if (newParentId && !doc.entities.some(e => e.id === newParentId)) { throw new Error(`New parent entity with id ${newParentId} not found`); }
  if (newParentId && wouldLoop(doc.entities, id, newParentId)) { throw new Error(`Re-parenting would create a cycle`); }
  if (newParentId) {
    moveItem(doc.entities, id, newParentId, 'inside');
  } else {
    const entity = doc.entities.find(e => e.id === id)!;
    delete entity.parentId;
    reorder(doc.entities);
  }
}

/**
 * The chain of entities from the top of the tree down to the given entity.
 * @throws when the entity is not found.
 */
export function entityChain(doc: DesignDocument, id: string): Entity[] {
  if (!doc.entities.some(e => e.id === id)) { throw new Error(`Entity with id ${id} not found`); }
  return chainOf(doc.entities, id);
}

/**
 * Updates an entity in the design document.
 * @throws when the entity is not found.
 */
export function updateEntity(doc: DesignDocument, id: string, changes: Partial<Omit<Entity, 'id' | 'parentId'>>): void {
  const entity = doc.entities.find(e => e.id === id);
  if (!entity) { throw new Error(`Entity with id ${id} not found`); }
  Object.assign(entity, changes);
}

/** Removes an entity from the design document; its children move up to its parent. */
export function removeEntity(doc: DesignDocument, id: string): void {
  if (!doc.entities.some(e => e.id === id)) { throw new Error(`Entity with id ${id} not found`); }
  removeItem(doc.entities, id);
}

/** The child entities of a parent (undefined: the top-level entities), in their order. */
export function childEntities(doc: DesignDocument, parentId?: string): Entity[] {
  return childrenOf(doc.entities, parentId);
}

/** The mechanics of an entity with those of its parents; the nearest one wins when names repeat. */
export function effectiveMechanics(doc: DesignDocument, id: string): { [key: string]: any } {
  const result: { [key: string]: any } = {};
  for (const entity of entityChain(doc, id)) { Object.assign(result, entity.mechanics); }
  return result;
}

/** Makes an ID from a name: "Big Slime" -> "big-slime". */
export function slug(name: string): string {
  const full = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'item';
  // Keep IDs readable: at most about 40 characters, cut between words. A name that is a whole
  // sentence (as imports sometimes give) becomes its first few words.
  if (full.length <= 40) { return full; }
  const words = full.split('-');
  let id = words[0].slice(0, 40);
  for (const word of words.slice(1)) {
    if (id.length + 1 + word.length > 40) { break; }
    id += `-${word}`;
  }
  return id;
}

/** The trees of a design document. */
export type TreeKey = 'ui' | 'levels' | 'entities' | 'events' | 'quests';

/** The list of items of one tree. */
export function treeItems(doc: DesignDocument, tree: TreeKey): { id: string; name: string; parentId?: string }[] {
  return doc[tree];
}

/**
 * Gives an item of a tree a new ID; the items inside it follow, and so do the paths of an entity's
 * generated files (assets/<id>/...), whose folder is renamed with it, and the quests that name an event.
 * @throws Error saying what is wrong with the new ID (empty, not unique, odd characters).
 */
export function changeId(doc: DesignDocument, tree: TreeKey, id: string, newId: string): void {
  renameId(treeItems(doc, tree), id, newId);
  if (tree === 'events') { followEventIds(doc.quests, new Map([[id, newId]])); }
  // The entity's generated files move with it (the Game Design tab renames assets/<id>/), so
  // the paths in its concept art, 3D models and sounds follow.
  const entity = tree === 'entities' && newId !== id ? doc.entities.find(e => e.id === newId) : undefined;
  if (!entity) { return; }
  const moved = (path: string) => path.startsWith(`assets/${id}/`) ? `assets/${newId}/${path.slice(`assets/${id}/`.length)}` : path;
  for (const list of [entity.conceptArt?.conceptImages, entity.conceptArt?.tPoses, entity.models, ...(entity.sounds ?? []).map(s => s.files)]) {
    for (const choice of list ?? []) { choice.value = moved(choice.value); }
  }
  // Linked files in that folder follow as well.
  for (const file of entity.files ?? []) { file.path = moved(file.path); }
}

/**
 * After a rename: an item that still has the placeholder ID it got when it was added (such as
 * "new-part-18") gets an ID made from its new name. An entity that has concept art, 3D models or sounds
 * keeps its ID, * since its files are in assets/<id>/.
 */
export function idFollowsName(doc: DesignDocument, tree: TreeKey, id: string): void {
  const items = treeItems(doc, tree);
  const item = items.find(i => i.id === id);
  if (!item || !isPlaceholderId(id)) { return; }
  if (tree === 'entities' && ((item as Entity).conceptArt || (item as Entity).models || (item as Entity).sounds)) { return; }
  const base = slug(item.name);
  if (isPlaceholderId(base)) { return; }
  changeId(doc, tree, id, uniqueId(items.filter(i => i !== item), base));
}

/** Puts a tree's list in tree order (parents before children), changing the list itself. */
function reorder<T extends TreeItem>(items: T[]): void {
  items.splice(0, items.length, ...depthFirst(items));
}
