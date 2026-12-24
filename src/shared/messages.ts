/**
 * The messages the extension and its webviews send each other.
 *
 * A webview is a small web page inside a VS Code tab. It cannot call the extension's functions
 * directly; the two sides talk by posting messages (plain objects). Both sides import the types
 * below, so if one side sends a message the other does not understand, TypeScript reports it at
 * compile time instead of the UI silently doing nothing.
 *
 * Each message has a `type` field. TypeScript uses it to know which other fields are present
 * (this is called a "discriminated union").
 */

import type { SearchItem } from './treeFilter';
import type { DesignDocument, Choice, CropArea, VisualType, LevelChanges, UiChanges, EventChanges, QuestChanges, TreeKey, LinkedFile } from '../model/designDocument';
import type { DropPosition } from '../model/tree';
import type { MergeProposal } from '../gdd/mergeProposal';
import type { SimpleFieldKey } from '../model/fields';

// ---------------------------------------------------------------------------------------------
// Shared pieces
// ---------------------------------------------------------------------------------------------

/** A status line shown inside a webview. 'busy' shows while work is running. */
export interface Status {
  kind: 'info' | 'error' | 'busy';
  message: string;
}

/** The AI model settings, as shown in the AI models tab. */
export interface AiState {
  operations: Record<string, { provider: string; model: string }>;
  operationLabels: Record<string, string>;
  providerLabels: Record<string, string>;
  ollamaModels: string[];
  ollamaHost: string;
  /** Where the choices are saved, in words for the user. */
  savedIn: string;
  /** The Claude Code models, and whether the signed-in account may use each (undefined: not checked). */
  claudeModels: { alias: string; fullName?: string; available?: boolean; reason?: string }[];
  /** The image operations (run in ComfyUI): the chosen model of each, and their labels. */
  imageOperations: Record<string, { provider: string; model: string }>;
  imageOperationLabels: Record<string, string>;
  imageProviderLabels: Record<string, string>;
  /** For each image operation, the model files installed in its ComfyUI folder. */
  imageModels: Record<string, string[]>;
  /**
   * For each image operation: the custom workflow file chosen for it (if any), what is wrong with
   * that file (if anything), and whether Brikstep has a built-in workflow for it.
   */
  imageWorkflows: Record<string, { path?: string; problem?: string; builtIn: boolean }>;
  /** For each image operation, what kind of model it needs and where ComfyUI keeps it. */
  imageModelHints: Record<string, string>;
  comfyuiHost: string;
  comfyReachable: boolean;
  /** Whether the ComfyUI address points at this computer, so Brikstep can start it. */
  comfyIsLocal: boolean;
}

/** The workflows listed in the side bar (see the README's User interface section). */
export type WorkflowId =
  | 'aiModels' | 'gameDesign' | 'conceptArt' | 'entities3d' | 'texturing' | 'cloth' | 'rigging' | 'entities2d'
  | 'levels' | 'music' | 'soundEffects' | 'development';

// ----- 3D to cloth tab -----

/** A model file the 3D to cloth tab offers or made. */
export interface ClothFile {
  /** The path Brikstep uses: relative to the design document's folder, or a full path. */
  path: string;
  /** What the list shows. */
  label: string;
  /** For a result: true when it is already linked in the entity's Files list. */
  linked?: boolean;
}

export type ClothToWebview =
  | {
      type: 'state';
      documentName: string | null;
      /** The 3D entities (3D, Composite 3D, Cloth); Cloth entities first. */
      entities: { id: string; name: string; visualType?: string }[];
      /** The chosen entity, or '' for none (results then go to assets/cloth). */
      entityId: string;
      meshes: ClothFile[];
      mesh: string;
      /** Models of the body the cloth hangs on (the entity it is a part of), and the chosen one ('' for none). */
      bodies: ClothFile[];
      body: string;
      keep: string;
      pin: string;
      faces: number;
      results: ClothFile[];
      /** The Blender program that will run, or why none was found. */
      blender: { path?: string; problem?: string };
      running: boolean;
    }
  | { type: 'status'; status: Status | null };

export type ClothFromWebview =
  | { type: 'ready' }
  | { type: 'chooseDocument' }
  | { type: 'chooseBlender' }
  | { type: 'selectEntity'; entityId: string }
  | { type: 'selectMesh'; path: string }
  | { type: 'chooseMeshFile' }
  | { type: 'selectBody'; path: string }
  | { type: 'chooseBodyFile' }
  | { type: 'setOptions'; keep: string; pin: string; faces: number }
  | { type: 'run' }
  | { type: 'link'; path: string }
  | { type: 'openFile'; path: string }
  | { type: 'revealFile'; path: string };

// ---------------------------------------------------------------------------------------------
// Game Design tab
// ---------------------------------------------------------------------------------------------

/** Messages from the extension to the Game Design webview. */
export type GameDesignToWebview =
  /** The whole document, sent whenever the file changes. */
  /** assetFolders: the IDs of the entities that have a folder of generated files (assets/<id>/). */
  /** missingFiles: the paths of linked files (Files lists) that do not exist on disk. */
  | { type: 'state'; design: DesignDocument; presets: string[]; assetFolders: string[]; missingFiles: string[] }
  /** The headings of the sections the user folded away earlier (sent once, when the tab opens). */
  | { type: 'folded'; headings: string[] }
  /** The file could not be read; the form is hidden and the message explains why. */
  | { type: 'parseError'; message: string }
  | { type: 'status'; status: Status | null };

/** The trees of the Game Design tab, which work the same way. */
export type TreeName = TreeKey;

/** The trees whose items have a Files list. */
export type FileTreeName = Exclude<TreeName, 'events' | 'quests'>;

export type { LevelChanges, UiChanges, EventChanges, QuestChanges, DropPosition };

/** The entity fields the Game Design tab can change in one go. */
export interface EntityChanges {
  name?: string;
  description?: string;
  visualHints?: string[];
  animations?: string[];
  soundEffects?: string[];
  mechanics?: { [key: string]: string | number };
  visualType?: VisualType | '';
  files?: LinkedFile[];
}

/** Messages from the Game Design webview to the extension. */
export type GameDesignFromWebview =
  | { type: 'ready' }
  /** The user folded or unfolded a section; these are the headings of all folded sections now. */
  | { type: 'setFolded'; headings: string[] }
  | { type: 'setName'; value: string }
  | { type: 'setField'; key: SimpleFieldKey; value: string | string[] }
  | { type: 'applyPreset'; name: string }
  | { type: 'importDocument' }
  | { type: 'openAsText' }
  | { type: 'openWorkflow'; id: WorkflowId }
  /** Add a UI element, level or entity: at the top of its tree, or inside parentId. */
  /** Give an item of a tree a new ID; the items inside it follow, and so do the quests that name an event. */
  | { type: 'changeId'; tree: TreeName; id: string; newId: string }
  | { type: 'addUiElement'; name: string; parentId?: string }
  | { type: 'updateUiElement'; id: string; changes: UiChanges }
  | { type: 'removeUiElement'; id: string }
  | { type: 'addLevel'; name: string; parentId?: string }
  | { type: 'updateLevel'; id: string; changes: LevelChanges }
  | { type: 'removeLevel'; id: string }
  | { type: 'addEntity'; name: string; parentId?: string }
  | { type: 'updateEntity'; id: string; changes: EntityChanges }
  | { type: 'removeEntity'; id: string }
  | { type: 'addEvent'; name: string; parentId?: string }
  | { type: 'updateEvent'; id: string; changes: EventChanges }
  | { type: 'removeEvent'; id: string }
  /** Add a questchain, or a quest inside the questchain parentId. */
  | { type: 'addQuest'; name: string; parentId?: string }
  | { type: 'updateQuest'; id: string; changes: QuestChanges }
  | { type: 'removeQuest'; id: string }
  /**
   * Let the user pick a file for entry `index` of an item's Files list (a file dialog). The path is
   * stored relative to the design document; an empty name becomes the file's name.
   */
  | { type: 'chooseFile'; tree: FileTreeName; id: string; index: number }
  /** Open a linked file in VS Code (path as stored in the Files list). */
  | { type: 'openFile'; path: string }
  /**
   * Move an item of a tree (with everything inside it) before, after or inside another one.
   * targetId undefined moves it to the end of the top level.
   */
  | { type: 'moveTreeItem'; tree: TreeName; id: string; targetId?: string; position: DropPosition };


// ---------------------------------------------------------------------------------------------
// AI models tab
// ---------------------------------------------------------------------------------------------

/** Messages from the extension to the AI models webview. */
export type AiModelsToWebview =
  | { type: 'state'; ai: AiState }
  | { type: 'status'; status: Status | null };

/** Messages from the AI models webview to the extension. */
export type AiModelsFromWebview =
  | { type: 'ready' }
  /** Write Agent Skills into the project, for AI assistants that edit Brikstep files. */
  | { type: 'createSkills' }
  | { type: 'setOperation'; operation: string; provider: string; model: string }
  /** Choose the ComfyUI model of an image operation. */
  | { type: 'setImageOperation'; operation: string; model: string }
  /** Choose a custom ComfyUI workflow file for an image operation (opens a file dialog). */
  | { type: 'chooseImageWorkflow'; operation: string }
  /** Go back to the built-in workflow of an image operation. */
  | { type: 'useBuiltInWorkflow'; operation: string }
  /** Save the built-in workflow, with Brikstep's markers, as a starting point for a custom one. */
  | { type: 'saveStarterWorkflow'; operation: string }
  | { type: 'refreshModels' }
  /** Start Ollama's app, to download more models. */
  | { type: 'openOllama' }
  /** Open Ollama's model library website. */
  | { type: 'browseOllamaModels' }
  /** Open ComfyUI's web page in the browser. */
  | { type: 'openComfyUi' }
  /** Start ComfyUI on this computer. */
  | { type: 'startComfyUi' }
  /** Open the ComfyUI folder that holds the models of an image operation. */
  | { type: 'openComfyModelFolder'; operation: string };

// ---------------------------------------------------------------------------------------------
// Concept art tab
// ---------------------------------------------------------------------------------------------

/** The steps of the concept art pipeline that generate options. */
export type ConceptStepId = 'prompts' | 'conceptImages' | 'tPoses';

/** An image option, with the address the webview can load it from. */
export interface ImageChoice extends Choice {
  uri: string;
  /** For an option from the entity's Files list: its name and type, to show in the tab. */
  linked?: string;
}

/** One entity as the concept art tab shows it. */
export interface ConceptEntityView {
  id: string;
  name: string;
  description: string;
  visualType?: VisualType;
  /** linked: for a prompt from a Prompt file in the entity's Files list, that file's name. */
  prompts: (Choice & { linked?: string })[];
  /** The text of the prompt box: what the user typed or edited, or else the chosen prompt. */
  prompt: string;
  conceptImages: ImageChoice[];
  crop?: CropArea;
  tPoses: ImageChoice[];
  /** For each step, why this entity cannot run it yet, or null when it can. */
  notReady: Record<ConceptStepId, string | null>;
}

/** Messages from the extension to the concept art webview. */
export type ConceptToWebview =
  | { type: 'state'; documentName: string; entities: ConceptEntityView[]; running: boolean }
  /** No design document is open yet, or it cannot be read. */
  | { type: 'noDocument'; message: string }
  | { type: 'status'; status: Status | null };

/** Messages from the concept art webview to the extension. */
export type ConceptFromWebview =
  | { type: 'ready' }
  | { type: 'chooseDocument' }
  /** Run a step for every listed entity; count is the number of options per entity. */
  | { type: 'run'; step: ConceptStepId; entityIds: string[]; count: number }
  /** imageSize: the chosen image's size in pixels, so a linked Cropped Concept can be used whole. */
  | { type: 'choose'; entityId: string; step: ConceptStepId; index: number; imageSize?: { width: number; height: number } }
  /** Undo choosing an option, so nothing is chosen in the step. */
  | { type: 'unchoose'; entityId: string; step: ConceptStepId; index: number }
  | { type: 'editDescription'; entityId: string; value: string }
  | { type: 'setCrop'; entityId: string; crop: CropArea }
  /** The text of the prompt box. */
  | { type: 'editPrompt'; entityId: string; value: string }
  | { type: 'openGameDesign' };

// ----- 3D Entities tab -----

/** A 3D model of an entity, as the 3D Entities tab shows it. */
export interface ModelView {
  /** Its location, as stored in the design document. */
  path: string;
  chosen: boolean;
  /** The webview address of its preview picture, when there is one. */
  previewUri?: string;
  /** True when the file is gone. */
  missing: boolean;
  /** For a model from the entity's Files list: its name and type. */
  linked?: string;
}

/** One entity as the 3D Entities tab shows it. */
export interface ModelEntityView {
  id: string;
  name: string;
  description: string;
  visualType?: VisualType;
  /** The names of the 3D entities inside it that together make its mesh. */
  parts: string[];
  /** The picture its models are made from. */
  source?: { uri: string; label: string };
  models: ModelView[];
  /** Why no model can be made yet, or null when one can. */
  notReady: string | null;
}

export type Entities3dToWebview =
  /** tree: every entity of the document, also those without a 3D type, for the search box. */
  | { type: 'state'; documentName: string; entities: ModelEntityView[]; tree: SearchItem[]; useConcept: boolean; running: boolean }
  /** No design document is open yet, or it cannot be read. */
  | { type: 'noDocument'; message: string }
  | { type: 'status'; status: Status | null };

export type Entities3dFromWebview =
  | { type: 'ready' }
  | { type: 'chooseDocument' }
  | { type: 'openGameDesign' }
  /** Whether entities without a T-pose use their concept image. */
  | { type: 'useConcept'; value: boolean }
  /** Make `count` models of about `faces` faces for every listed entity. */
  | { type: 'run'; entityIds: string[]; count: number; faces: number }
  | { type: 'choose'; entityId: string; path: string }
  | { type: 'openFile'; path: string }
  | { type: 'revealFile'; path: string };

// ----- Sound Effects tab -----

/** A generated sound, as the Sound Effects tab shows it. */
export interface SoundView {
  /** Its location, as stored in the design document. */
  path: string;
  /** The webview address, to play it. */
  uri: string;
  chosen: boolean;
  /** True when the file is gone. */
  missing: boolean;
}

/** One sound effect of an entity, such as "footsteps". */
export interface SoundEffectView {
  name: string;
  /** False when it is no longer in the entity's Sound effects list, but still has generated sounds. */
  listed: boolean;
  prompt: string;
  seconds: number;
  sounds: SoundView[];
}

export interface SoundEntityView {
  id: string;
  name: string;
  description: string;
  effects: SoundEffectView[];
}

/** Names one sound effect of one entity. */
export interface SoundEffectRef { entityId: string; name: string }

export type SoundEffectsToWebview =
  /** entities: every entity, also those without sound effects. tree: the same ones, for the search box. */
  | { type: 'state'; documentName: string; entities: SoundEntityView[]; tree: SearchItem[]; running: boolean }
  | { type: 'noDocument'; message: string }
  | { type: 'status'; status: Status | null };

export type SoundEffectsFromWebview =
  | { type: 'ready' }
  | { type: 'chooseDocument' }
  | { type: 'openGameDesign' }
  /** Let the text model write the prompts that are still empty. */
  | { type: 'writePrompts'; effects: SoundEffectRef[] }
  /** Make `count` sounds for every listed sound effect; `trim` cuts off silence at both ends. */
  | { type: 'run'; effects: SoundEffectRef[]; count: number; trim: boolean }
  | ({ type: 'editPrompt'; value: string } & SoundEffectRef)
  | ({ type: 'editSeconds'; value: number } & SoundEffectRef)
  | { type: 'addEffect'; entityId: string; name: string }
  /** Choose a sound, or with `on` false unselect it. */
  | ({ type: 'choose'; path: string; on: boolean } & SoundEffectRef)
  | { type: 'revealFile'; path: string };

// ----- Texturing tab -----

/** A file the Texturing tab offers: a 3D model, a reference image, or a result. */
export interface TexturingFile {
  /** The path Brikstep uses: relative to the design document's folder, or a full path. */
  path: string;
  /** What the list shows. */
  label: string;
  /** A webview address, for pictures shown in the tab. */
  uri?: string;
}

export type TexturingToWebview =
  | {
      type: 'state';
      documentName: string | null;
      entities: { id: string; name: string }[];
      /** The chosen entity, or '' for none (results then go to assets/textured). */
      entityId: string;
      meshes: TexturingFile[];
      images: TexturingFile[];
      mesh: string;
      image: string;
      imageUri?: string;
      results: TexturingFile[];
      /** The custom workflow of the texturing step, and what is wrong with it. */
      workflow: { path?: string; problem?: string };
      running: boolean;
    }
  | { type: 'status'; status: Status | null };

export type TexturingFromWebview =
  | { type: 'ready' }
  | { type: 'chooseDocument' }
  | { type: 'chooseWorkflow' }
  | { type: 'selectEntity'; entityId: string }
  | { type: 'selectMesh'; path: string }
  | { type: 'chooseMeshFile' }
  | { type: 'selectImage'; path: string }
  | { type: 'chooseImageFile' }
  | { type: 'run'; count: number }
  | { type: 'openFile'; path: string }
  | { type: 'revealFile'; path: string };

// ---------------------------------------------------------------------------------------------
// Merge proposal editor
// ---------------------------------------------------------------------------------------------

/** Messages from the extension to the merge proposal webview. */
export type MergeProposalToWebview =
  /** The whole proposal, sent whenever the file changes; `error` when the file cannot be read. */
  | { type: 'state'; proposal?: MergeProposal; error?: string }
  | { type: 'status'; status: Status | null };

/** Messages from the merge proposal webview to the extension. Each change is saved to the file at once. */
export type MergeProposalFromWebview =
  | { type: 'ready' }
  /** Keep Current: the proposed value of a section becomes its current value. */
  | { type: 'keepCurrent'; key: string }
  /** Use Imported / Add Imported: `index` is the position in the section's imported list. */
  | { type: 'useImported'; key: string; index: number }
  | { type: 'addImported'; key: string; index: number }
  /** The user typed in a proposed box. */
  | { type: 'editProposed'; key: string; text: string }
  /** Write the proposal into the design document. */
  | { type: 'apply' }
  | { type: 'openDocument' }
  | { type: 'openAsText' };
