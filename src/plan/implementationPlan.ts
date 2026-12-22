/**
 * The implementation plan (README: "Development Iteration").
 *
 * From the design document, Brikstep proposes a plan to build the game in small steps, written so
 * that a less capable model (or a person) can take one task at a time:
 *   - every task is small, names the parts of the design document to read, lists its steps and
 *     says how to check it is done (with tests);
 *   - tasks are ordered so the game is playable from the second milestone on, and every task only
 *     depends on tasks before it (parents before children, foundations before content);
 *   - the plan starts with guidelines that say how to work: one task at a time, tests first,
 *     never edit the design document, commit after each task, and so on.
 *
 * The plan is a Markdown file next to the design document ("game.gdd.md" -> "game.plan.md").
 * It is made by fixed rules, not by an AI, so it costs nothing and gives the same result every
 * time. Proposing it again after the design changed keeps each task's status and notes (tasks are
 * matched by their ID), the commands that were filled in, and the Questions and Notes sections.
 *
 * This file does not import VS Code, so it is unit tested.
 */

import {
  DesignDocument, Entity, Level, UiElement, effectiveMechanics, isGenerated, meshParts, assemblyOf, eventsOfQuest, effectiveMusic, effectiveProperties, slug,
} from '../model/designDocument';
import { chainOf, depthFirst } from '../model/tree';
import { serializeEvent, serializeQuest, serializeEntity, serializeLevel, serializeUiElement } from '../gdd/markdown';
import { GDD_SECTIONS, SimpleFieldKey } from '../model/fields';
import { getField } from '../model/fields';

/** "game.gdd.md" -> "game.plan.md". */
export function planFileName(gddFileName: string): string {
  return gddFileName.replace(/\.gdd\.md$/i, '') + '.plan.md';
}

/** What a task asks the builder to read in the design document. */
type ReadRef =
  | { field: SimpleFieldKey }
  | { entity: string }
  | { level: string }
  | { ui: string }
  | { event: string }
  | { quest: string };

/** One task of the plan. */
export interface PlanTask {
  /** Stable across re-proposals, for example "entity-ghoul". */
  id: string;
  title: string;
  dependsOn: string[];
  read: ReadRef[];
  goal: string;
  steps: string[];
  doneWhen: string[];
}

interface Milestone {
  title: string;
  purpose: string;
  tasks: PlanTask[];
}

export type TaskStatus = 'to do' | 'done' | 'blocked';

// ---------------------------------------------------------------------------------------------
// Engines
// ---------------------------------------------------------------------------------------------

/** What the plan says about the engine the design document names. */
interface EngineProfile {
  name: string;
  language: string;
  tests: string;
  testCommand: string;
  runCommand: string;
  gitignore: string;
  layout: string[];
  /** How to attach the separate meshes of a Composite 3D entity to each other. */
  attachMeshes: string;
  /** How to simulate a Cloth entity. */
  cloth: string;
}

const ENGINES: { match: RegExp; profile: EngineProfile }[] = [
  {
    match: /godot/i,
    profile: {
      name: 'Godot 4', language: 'GDScript (typed: give variables and functions types)',
      tests: 'GUT (Godot Unit Test), installed in addons/gut',
      testCommand: 'godot --headless -s addons/gut/gut_cmdln.gd -gdir=res://tests -gexit',
      runCommand: 'godot --path .',
      gitignore: 'the .godot/ folder and export output',
      layout: ['scenes/ - one scene per level, entity and UI element', 'scripts/ - the code', 'data/ - values from the design document (JSON)', 'assets/ - generated assets (Brikstep writes assets/<entity id>/)', 'tests/ - GUT tests'],
      attachMeshes: 'put each part\'s MeshInstance3D under the first part\'s Skeleton3D (its skeleton path pointing there), so they share one skeleton; a rigid part without bones goes under a BoneAttachment3D',
      cloth: 'a SoftBody3D with the cloth mesh, its edge vertices pinned (pinned points) to a BoneAttachment3D of what it hangs from',
    },
  },
  {
    match: /unity/i,
    profile: {
      name: 'Unity', language: 'C#',
      tests: 'the Unity Test Framework (Edit Mode tests for logic, Play Mode tests for behaviour in a scene)',
      testCommand: 'Unity -batchmode -projectPath . -runTests -testPlatform EditMode -testResults TestResults.xml',
      runCommand: 'open the project in the Unity editor and press Play',
      gitignore: 'Library/, Temp/, Obj/, Build/, Logs/ and UserSettings/',
      layout: ['Assets/Scenes/ - one scene per level', 'Assets/Scripts/ - the code', 'Assets/Prefabs/ - one prefab per entity and UI element', 'Assets/Data/ - values from the design document', 'Assets/Tests/EditMode and Assets/Tests/PlayMode - tests'],
      attachMeshes: 'give each part\'s SkinnedMeshRenderer the bones array and root bone of the first part (matched by bone name), so they share one skeleton; a rigid part without bones is parented to a bone\'s transform',
      cloth: 'the Cloth component on the part\'s SkinnedMeshRenderer, with its constraints painted so the vertices where it is attached do not move',
    },
  },
  {
    match: /unreal/i,
    profile: {
      name: 'Unreal Engine 5', language: 'C++ for systems and rules, Blueprints only for wiring and look',
      tests: 'Unreal\'s Automation tests (IMPLEMENT_SIMPLE_AUTOMATION_TEST)',
      testCommand: 'UnrealEditor-Cmd <Project>.uproject -ExecCmds="Automation RunTests <Project>; Quit" -unattended -nullrhi',
      runCommand: 'open the project in the Unreal editor and press Play',
      gitignore: 'Binaries/, Intermediate/, Saved/, DerivedDataCache/ (use Git LFS for .uasset and .umap files)',
      layout: ['Source/<Project>/ - C++ code, with a Tests/ folder', 'Content/Maps/ - one map per level', 'Content/Blueprints/ - one Blueprint per entity and UI element', 'Content/Data/ - Data Tables with values from the design document'],
      attachMeshes: 'add a Skeletal Mesh Component per part and make it follow the first part with Set Leader Pose Component (Copy Pose From Mesh when the skeletons differ); a rigid part without bones is attached to a socket',
      cloth: 'Chaos Cloth: create clothing data on the part\'s skeletal mesh and paint its Max Distance to 0 where it is attached',
    },
  },
  {
    match: /three/i,
    profile: {
      name: 'Three.js', language: 'TypeScript (strict mode), built with Vite',
      tests: 'Vitest',
      testCommand: 'npm test',
      runCommand: 'npm run dev',
      gitignore: 'node_modules/ and dist/',
      layout: ['src/ - the code, one module per system, entity kind and UI element', 'src/data/ - values from the design document (JSON)', 'public/assets/ - generated assets', 'tests/ - Vitest tests'],
      attachMeshes: 'bind each part\'s SkinnedMesh to the first part\'s Skeleton (mesh.bind(skeleton)), so they share one skeleton; a rigid part without bones is added as a child of a bone',
      cloth: 'Three.js has no cloth of its own: a small Verlet cloth over the mesh\'s vertices (or a physics library with soft bodies), its attached vertices following the bones',
    },
  },
];

const GENERIC_ENGINE: EngineProfile = {
  name: 'not chosen yet', language: 'the main language of the chosen engine',
  tests: 'the usual unit test framework of the chosen engine',
  testCommand: '(fill in once the engine is chosen)',
  runCommand: '(fill in once the engine is chosen)',
  gitignore: 'the engine\'s generated and cache folders',
  layout: ['a folder for scenes or levels', 'a folder for code', 'data/ - values from the design document', 'assets/ - generated assets', 'tests/'],
  attachMeshes: 'use the engine\'s way to let several meshes share one skeleton (or attach a rigid mesh to a bone)',
  cloth: 'use the engine\'s cloth or soft-body simulation, with the vertices where it is attached pinned',
};

function engineProfile(engine: string): EngineProfile {
  return ENGINES.find(e => e.match.test(engine))?.profile ?? GENERIC_ENGINE;
}

// ---------------------------------------------------------------------------------------------
// Guidelines
// ---------------------------------------------------------------------------------------------

/** How to work on the plan. Shown at the top of the plan and in every task prompt. */
export const PLAN_GUIDELINES: string[] = [
  '**One task at a time.** Take the first task whose Status is "to do" and whose "Depends on" tasks are all done. Do only that task.',
  '**Read before you write.** Read the task, the Project facts and the parts of the design document the task names. Look at the existing code it touches. Do not guess what is in a file: open it.',
  '**Test first.** Write a test that checks what the task asks for and see it fail. Then write the code until it passes. Run the whole test command at the end: every test must pass, not only the new ones.',
  '**Never weaken tests.** Do not delete, skip or loosen a test to make it pass. If a test is wrong, say why in the task\'s Notes and fix it on purpose.',
  '**Keep it small.** Change only what the task needs. Do not rename, move or rewrite code outside the task, and do not add features the task does not ask for.',
  '**Keep the game running.** After every task the game must still start and everything that worked before must still work.',
  '**Values come from the data files.** Numbers and names from the design document (HP, speed, prices, texts) go into the data files, never directly into the code, so a designer can change them.',
  '**Assets go through the asset loader.** Never load an asset file directly. The loader uses the asset Brikstep generated when it exists, and a simple placeholder (a coloured shape with the name on it, a beep, a silent clip) when it does not.',
  '**The design document is read-only.** Never edit the .gdd.md file. When it is unclear or contradicts itself, choose the simplest option, write the question and your choice under "Questions" at the end of this plan, and carry on.',
  '**Finish properly.** When the task is done and all tests pass: set its Status to done, add a line "- **Notes:** ..." under it with anything the next person must know (one or two sentences), and commit with the message "<task ID>: <task title>".',
  '**When stuck, say so.** After two failed attempts at the same problem, stop: set the Status to blocked, explain the problem in its Notes, undo half-finished changes, and go on with the next task that does not depend on it.',
];

// ---------------------------------------------------------------------------------------------
// Proposing a plan
// ---------------------------------------------------------------------------------------------

/** The tasks for a design document, grouped in milestones, in the order they should be built. */
export function planMilestones(doc: DesignDocument): Milestone[] {
  const engine = engineProfile(doc.engine);
  const milestones: Milestone[] = [];

  // 1. Foundation: an empty project that runs, with tests, data files and the asset loader.
  milestones.push({
    title: 'Foundation',
    purpose: 'An empty project that starts, with tests, data files and the asset loader that every later task uses.',
    tasks: [
      {
        id: 'setup-project', title: 'Create the project', dependsOn: [], read: [{ field: 'engine' }, { field: 'perspective' }],
        goal: `An empty ${engine === GENERIC_ENGINE ? 'game' : engine.name} project in this repository that starts and shows an empty scene.`,
        steps: [
          engine === GENERIC_ENGINE ? 'The design document names no engine. Pick the simplest engine that fits the genre and perspective, write it under Questions, and fill in the Project facts.' : `Create a ${engine.name} project in the repository's root folder.`,
          `Make the folders: ${engine.layout.join('; ')}.`,
          `Add a .gitignore for ${engine.gitignore}. Keep the design document, the plan and the assets/ folder in Git.`,
          'Add a main scene that opens when the game starts and shows the game\'s name.',
        ],
        doneWhen: ['The game starts and shows its name.', 'git status shows no generated or cache files.'],
      },
      {
        id: 'setup-tests', title: 'Set up automatic tests', dependsOn: ['setup-project'], read: [],
        goal: `Tests with ${engine.tests} that run with one command.`,
        steps: [
          `Install ${engine.tests}.`,
          'Write one small test that passes (for example, that the main scene loads).',
          'Write the commands under "Project facts" in this plan if they differ from what is there: how to run the tests, and how to start the game.',
        ],
        doneWhen: ['The test command runs the test and reports that it passed.', 'A test made to fail on purpose is reported as failed (then undo it).'],
      },
      {
        id: 'data-files', title: 'Put the design values in data files', dependsOn: ['setup-tests'], read: [{ field: 'globalSystems' }],
        goal: 'The values of the design document in data files the code reads, with a small module to look them up.',
        steps: [
          'Create a data file for entities (each entity ID with its mechanics, including the ones it inherits from its parents), one for levels (ID, parent, kind, music, properties) and one for the UI (ID, parent, kind, properties).',
          'Copy the values from the design document. Keep its IDs exactly: they are used everywhere, including the assets/<entity id>/ folders.',
          'Write a module that loads the files and gives the values of an entity, level or UI element by ID.',
        ],
        doneWhen: ['A test reads one mechanic of one entity and gets the value in the design document.', 'Asking for an unknown ID gives a clear error, not a crash.'],
      },
      {
        id: 'asset-loader', title: 'Build the asset loader with placeholders', dependsOn: ['setup-tests'], read: [],
        goal: 'One place that gives the asset for an entity, level or UI element: the generated one when it exists, otherwise a placeholder made in code.',
        steps: [
          'Brikstep stores generated files in assets/<entity id>/; the design document marks the chosen ones with [x] under each entity\'s Concept art, 3D models and Generated sounds. Read the chosen file from there when it exists.',
          'Items can also list existing files under "#### Files" in the design document, as "- [name](path) (type)", with paths relative to the design document\'s folder (types such as Low-Poly Model, Texture, Sprite Sheet, Level File, Music or Game-Ready Art). Use a listed file of the right type when there is one.',
          'When there is no file, make a placeholder in code: a coloured box, capsule or rectangle with the name written on it (a different colour per entity), a short beep for a sound effect, silence for music.',
          'Give every asset a name (entity ID plus what it is, such as "ghoul/walk") so missing ones can be listed.',
          'Log one line for each placeholder used, so it is easy to see which assets are still missing.',
        ],
        doneWhen: ['A test asks for an entity without generated files and gets a placeholder.', 'A test with a generated file present gets that file.'],
      },
    ],
  });

  // 2. First playable: the core loop with a placeholder player in a test room.
  milestones.push({
    title: 'First playable',
    purpose: 'The core loop works in a test room with placeholder graphics. From here on the game is always playable.',
    tasks: [
      {
        id: 'camera-and-controls', title: 'Camera and controls', dependsOn: ['asset-loader', 'data-files'], read: [{ field: 'perspective' }, { field: 'controls' }],
        goal: 'A placeholder player that moves with the controls in the design document, seen through the camera it describes.',
        steps: [
          'Make a test room from simple shapes (floor, a few walls or platforms).',
          'Put a placeholder player in it, and make it move with the controls in the design document, through the engine\'s input mapping (not hard-coded keys).',
          'Set up the camera as the perspective section says.',
        ],
        doneWhen: ['A test moves the player with a simulated input and checks that its position changed.', 'Playing the test room, the player moves as described.'],
      },
      {
        id: 'core-loop', title: 'The core loop', dependsOn: ['camera-and-controls'], read: [{ field: 'pitch' }, { field: 'coreLoop' }, { field: 'designPillars' }],
        goal: 'The moment-to-moment loop of the design document can be played once, from start to end, in the test room.',
        steps: [
          'Write the loop down as a short list of steps in the task Notes first (what the player does, what the game answers).',
          'Build each step with placeholders. Use only the simplest form of each rule: details come with the entities and systems later.',
          'Check the design pillars: when a choice has to be made, pick the option the pillars prefer.',
        ],
        doneWhen: ['A test plays the loop once through code (simulated input) and checks it ends where it should.', 'A person can play the loop in the test room.'],
      },
    ],
  });

  // 3. Global systems: the game-wide rules entities plug into.
  const systems = doc.globalSystems.filter(s => s.trim());
  if (systems.length > 0) {
    milestones.push({
      title: 'Global systems',
      purpose: 'The game-wide rules that entities and levels plug into, each on its own and tested.',
      tasks: systems.map(system => ({
        id: `system-${slug(system)}`, title: `System: ${shorten(system)}`, dependsOn: ['core-loop'], read: [{ field: 'globalSystems' }],
        goal: `The "${system}" system, as a separate module that entities and levels can use.`,
        steps: [
          'Write the rules of this system as a short list in the task Notes first, taken from the design document.',
          'Build it as a separate module with a small, clear interface. It must not know about specific entities: entities use it, not the other way round.',
          'Read its numbers from the data files.',
        ],
        doneWhen: ['Tests check each rule of the system on its own.', 'The core loop still works.'],
      })),
    });
  }
  const systemIds = milestones.flatMap(m => m.tasks).filter(t => t.id.startsWith('system-')).map(t => t.id);

  // 4. Entities, parents first: a parent holds what its children share.
  const entities = depthFirst(doc.entities) as Entity[];
  if (entities.length > 0) {
    milestones.push({
      title: 'Entities',
      purpose: 'Every character, enemy, item and object, with its mechanics. A parent entity is built first and holds what its children share.',
      tasks: entities.map(entity => entityTask(doc, entity, systemIds)),
    });
  }

  // 5. Levels, outer places first.
  const levels = depthFirst(doc.levels) as Level[];
  if (levels.length > 0) {
    milestones.push({
      title: 'Levels',
      purpose: 'Every place of the game, from the outside in. A place that holds other places is built first and gives them its music and properties.',
      tasks: levels.map(level => levelTask(doc, level)),
    });
  }

  // 6. UI.
  const ui = depthFirst(doc.ui) as UiElement[];
  milestones.push({
    title: 'User interface',
    purpose: 'Every menu, screen and HUD part, built from placeholders and connected to the game.',
    tasks: [
      {
        id: 'ui-framework', title: 'UI foundation', dependsOn: ['core-loop'], read: [],
        goal: 'A way to show and switch screens, and a simple theme every UI element uses.',
        steps: [
          'Build one place that opens and closes screens (menus, dialogs) and shows the HUD during play.',
          'Make a simple theme (font, colours, button style) that every UI element uses, so it can be restyled in one place later.',
          'UI elements read their texts and values from the data files and their images through the asset loader.',
        ],
        doneWhen: ['A test opens a screen and closes it again.'],
      },
      ...ui.map(element => uiTask(doc, element)),
    ],
  });

  // 7. Events and quests. Events come first, because quests start and end on them.
  const events = depthFirst(doc.events).filter(e => e.trigger || !doc.events.some(c => c.parentId === e.id));   // not the groups
  const quests = doc.quests.filter(q => q.parentId);
  if (events.length > 0 || quests.length > 0) {
    const tasks: PlanTask[] = [{
      id: 'events-foundation', title: 'Event system', dependsOn: ['core-loop', ...systemIds], read: [],
      goal: 'One place where the game reports that an event happened, by its ID, and other parts can listen for it.',
      steps: [
        'Build a small module with two functions: report an event by its ID, and listen for an event by its ID.',
        'Put the events of the design document in a data file (ID, name, trigger), and report an unknown ID as a clear error.',
      ],
      doneWhen: ['A test listens for an event, reports it and checks that the listener was called once.', 'A test with an unknown event ID gets a clear error.'],
    }];
    for (const event of events) {
      tasks.push({
        id: `event-${event.id}`, title: `Event: ${event.name}`, dependsOn: ['events-foundation'], read: [{ event: event.id }],
        goal: `The event ${event.id} is reported when its trigger happens.`,
        steps: [event.trigger ? `Report it at the place in the code where this happens: ${event.trigger}.` : 'The design document gives no trigger yet: write that under Questions, and only add a way to report it from a test.'],
        doneWhen: ['A test makes the trigger happen and checks that the event is reported.'],
      });
    }
    if (quests.length > 0) {
      tasks.push({
        id: 'quests-foundation', title: 'Quest system', dependsOn: ['events-foundation', 'ui-framework'], read: [],
        goal: 'A system that runs any quest from data, so a new quest needs no new code.',
        steps: [
          'Define the quest data: ID, questchain, the events it becomes available and ends on, how it is presented, its texts, objectives, event effects and rewards.',
          'Give each quest a state: not available, available, active or completed. Its events move it from one to the next.',
          'When one event both ends a quest and makes the next one available, complete the first one before offering the next.',
          'Show active quests with their objectives and texts in a simple quest log (use the one in the UI section when there is one).',
          'While a quest is active, run its event effects (animations, sounds, music, voice lines, cutscenes) through the asset loader.',
        ],
        doneWhen: ['A test runs a made-up chain of two quests, where one event ends the first and offers the second.', 'A test checks that a reward is given exactly once.'],
      });
    }
    for (const quest of quests) {
      const used = eventsOfQuest(doc, quest);
      const chain = doc.quests.find(q => q.id === quest.parentId);
      tasks.push({
        id: `quest-${quest.id}`, title: `Quest: ${quest.name}`,
        dependsOn: ['quests-foundation', ...events.filter(e => used.includes(e)).map(e => `event-${e.id}`)],
        read: [{ quest: quest.id }, ...used.map(e => ({ event: e.id }))],
        goal: `${quest.name}${chain ? ` (questchain ${chain.name})` : ''} can be played from start to end.`,
        steps: [
          'Add the quest to the quest data, with its texts exactly as in the design document.',
          quest.availableOn ? `It becomes available on: ${quest.availableOn}.` : 'It names no event that makes it available: offer it from the start of the game, and write that under Questions.',
          ...(quest.presentedBy ? [`How it is presented: ${quest.presentedBy}.`] : []),
          quest.endsOn ? `It ends on: ${quest.endsOn}.` : 'It names no event that ends it: end it when all its objectives are done, and write that under Questions.',
          ...(quest.eventEffects?.length ? [`Its event effects: ${quest.eventEffects.join('; ')}.`] : []),
          ...(quest.rewards ? [`Its rewards: ${Object.entries(quest.rewards).map(([k, v]) => `${k}: ${v}`).join('; ')}.`] : []),
        ],
        doneWhen: ['A test plays the quest through its events, from available to completed, and checks the rewards.'],
      });
    }
    milestones.push({ title: 'Events and quests', purpose: 'What happens in the game, and the quests that react to it.', tasks });
  }

  // 8. Rules and progression.
  const rules: PlanTask[] = [];
  // The rules build on the core loop and the systems; the order of the file already puts them
  // after the content, so a builder taking tasks from the top reaches them last.
  const afterContent = ['core-loop', ...systemIds];
  if (doc.progressionAndEconomy.trim()) {
    rules.push({
      id: 'progression-and-economy', title: 'Progression and economy', dependsOn: afterContent, read: [{ field: 'progressionAndEconomy' }],
      goal: 'Experience, unlocks, currencies and rewards as the design document describes them.',
      steps: ['List every reward, cost and unlock in the task Notes first.', 'Put all numbers in the data files.', 'Show the values in the HUD or menus that the UI section names.'],
      doneWhen: ['Tests check earning and spending, and that nothing can go below zero or past its maximum.'],
    });
  }
  if (doc.winLoseAndSaveRules.trim()) {
    rules.push({
      id: 'win-lose-and-save', title: 'Winning, losing and saving', dependsOn: afterContent, read: [{ field: 'winLoseAndSaveRules' }],
      goal: 'The end conditions, failure states and saving of the design document.',
      steps: ['Build winning and losing, and what happens after each.', 'Build saving and loading. Give the save file a version number, so later versions can still read old saves.'],
      doneWhen: ['A test saves, loads and compares the state.', 'A test reaches the win and the lose condition.'],
    });
  }
  if (doc.storyAndWorldSetting.trim()) {
    rules.push({
      id: 'story', title: 'Story', dependsOn: afterContent, read: [{ field: 'storyAndWorldSetting' }],
      goal: 'The story moments of the design document in the game, as data (texts and triggers), not code.',
      steps: ['Put every story text in a data file, so it can be edited and translated.', 'Trigger story moments from the places and events the story names.'],
      doneWhen: ['A test triggers one story moment and checks its text is shown.'],
    });
  }
  if (doc.multiplayerModel.trim() && !/^singleplayer$/i.test(doc.multiplayerModel.trim())) {
    rules.push({
      id: 'multiplayer', title: 'Multiplayer', dependsOn: ['core-loop'], read: [{ field: 'multiplayerModel' }],
      goal: `Prepare the game for its multiplayer model: ${doc.multiplayerModel.trim()}.`,
      steps: [
        'Keep the game state apart from input and display, so the state could be run by a server.',
        'Make every change to the state go through one place (commands or events), so it can be sent over a network later.',
        'Only build actual networking when the multiplayer model asks for it now.',
      ],
      doneWhen: ['A test changes the state only through commands and gets the same result as before.'],
    });
  }
  if (rules.length > 0) {
    milestones.push({ title: 'Rules and progression', purpose: 'What turns the content into a whole game.', tasks: rules });
  }

  // 9. Finish.
  const all = milestones.flatMap(m => m.tasks).map(t => t.id);
  milestones.push({
    title: 'Finish',
    purpose: 'Real assets, a full playthrough and a build to share.',
    tasks: [
      {
        id: 'real-assets', title: 'Use the generated assets', dependsOn: ['asset-loader', ...entities.filter(e => !e.parentId).map(e => `entity-${e.id}`)], read: [],
        goal: 'Every asset Brikstep has generated is used; the placeholders that are left are listed.',
        steps: ['Run the game and collect the asset loader\'s placeholder log.', 'Fix every asset that exists but is not picked up (wrong ID or path).', 'Write the list of still missing assets in the task Notes.'],
        doneWhen: ['No generated asset is reported as missing.'],
      },
      {
        id: 'playthrough', title: 'Play the whole game', dependsOn: [...new Set(['real-assets', all[all.length - 1]])], read: [{ field: 'scopeAndMilestones' }],
        goal: 'The game can be played from start to end without errors.',
        steps: ['Play from the start to the end (or the furthest point that exists).', 'Write every bug found as a new task at the end of this plan, with an ID, Status "to do" and steps.', 'Compare with the scope and milestones of the design document and note what is missing.'],
        doneWhen: ['The game was played to the end; the bugs are written down as tasks.'],
      },
      {
        id: 'release-build', title: 'Make a build', dependsOn: ['playthrough'], read: [{ field: 'engine' }],
        goal: 'A build of the game that runs on a computer without the engine installed.',
        steps: ['Set up the engine\'s export or build for the main platform.', 'Write the build command under Project facts.'],
        doneWhen: ['The build starts on a clean machine (or a clean user account).'],
      },
    ],
  });
  return milestones;
}

function entityTask(doc: DesignDocument, entity: Entity, systemIds: string[]): PlanTask {
  const parent = entity.parentId ? doc.entities.find(e => e.id === entity.parentId) : undefined;
  // A 3D part (see meshParts) is a piece of its parent's mesh, not a kind of its parent.
  const assembly = assemblyOf(doc, entity);
  const parts = meshParts(doc, entity);
  const children = doc.entities.filter(e => e.parentId === entity.id && !parts.includes(e));
  const mechanics = Object.entries(effectiveMechanics(doc, entity.id)).map(([k, v]) => `${k}: ${v}`);
  const steps: string[] = [];
  if (assembly) {
    const all = meshParts(doc, assembly);
    steps.push(`It is part ${all.indexOf(entity) + 1} of ${all.length} of ${assembly.name}'s ${assembly.visualType === 'Composite 3D' ? 'meshes' : 'mesh'}, not a kind of ${assembly.name}: ${all.indexOf(entity) === 0 ? 'it carries the base skeleton the other parts attach to' : `its skeleton attaches to the skeleton of the parts before it (${all.slice(0, all.indexOf(entity)).map(p => p.name).join(', ')})`}.`);
  } else if (parent) {
    steps.push(`Build it on ${parent.name}: reuse what ${parent.name} has, and only add or change what is different.`);
  }
  if (children.length > 0) {
    steps.push(`Put what ${children.map(c => c.name).join(', ')} share here, so they only add their differences.`);
  }
  const shown = isGenerated(entity);
  if (!shown) {
    steps.push('Its type is None: it is a grouping entry that never appears in the game by itself and has no look. Build it as the shared base (a base class, scene or prefab) that the entities inside it use.');
  } else {
    steps.push(...lookSteps(doc, entity, parts));
  }
  steps.push(mechanics.length > 0 ? `Its mechanics, read from the data files: ${mechanics.join('; ')}.` : shown ? 'It has no mechanics: build only its look and behaviour from the description.' : 'It has no mechanics: build only the behaviour its description gives the entities inside it.');
  if (entity.animations.length > 0) { steps.push(`Animation states${shown ? ' (placeholders for now)' : ' the entities inside it share'}: ${entity.animations.join(', ')}.`); }
  if (entity.soundEffects.length > 0) { steps.push(`Sound effects through the asset loader: ${entity.soundEffects.join(', ')}.`); }
  if (assembly) { steps.push(`Add it to ${assembly.name} and check ${assembly.name} in the test room.`); }
  else if (shown) { steps.push('Place one in the test room so it can be tried.'); }
  return {
    id: `entity-${entity.id}`,
    title: `Entity: ${entity.name}`,
    dependsOn: [parent ? `entity-${parent.id}` : 'core-loop', ...(parent ? [] : systemIds)],
    read: [{ entity: entity.id }],
    goal: `${entity.name} works in the game as the design document describes it${assembly ? `, as a part of ${assembly.name}` : parent ? `, as a kind of ${parent.name}` : ''}.`,
    steps,
    doneWhen: shown ? [
      mechanics.length > 0 ? 'Tests check its mechanics (for example taking damage, its speed, what it does when its value runs out).' : 'A test creates it and checks it appears.',
      'It can be tried in the test room.',
    ] : [
      mechanics.length > 0 ? 'Tests check the shared mechanics through a small test entity built on it.' : 'A test builds a small test entity on it.',
    ],
  };
}

/** The steps about an entity's look, which depend on its type and its 3D parts. */
function lookSteps(doc: DesignDocument, entity: Entity, parts: Entity[]): string[] {
  const engine = engineProfile(doc.engine);
  const loader = 'through the asset loader (a placeholder until Brikstep generates it)';
  const order = parts.map((p, i) => `${i + 1}. ${p.name}`).join(', ');
  switch (entity.visualType) {
    case '3D':
      return parts.length === 0 ? [`Its look: one 3D mesh, ${loader}.`] : [
        `Its look: one 3D mesh merged from its parts, in this order: ${order}. The first part carries the base skeleton; each next part's skeleton is joined to the skeleton built so far.`,
        'Merge the parts\' files into one mesh with one skeleton before it goes into the engine (for example with a Blender script kept in the repository), and load the merged mesh ' + loader + '. Until the parts exist, show a placeholder.',
      ];
    case 'Composite 3D':
      return parts.length === 0 ? [`Its look: several meshes attached in the engine, but it has no 3D parts yet. Show a placeholder ${loader}, and write under Questions that its parts are missing.`] : [
        `Its look: several separate meshes, attached to each other in the engine, in this order: ${order}. The first part carries the base skeleton; each next part attaches to the skeleton built so far.`,
        `Load each part ${loader} and attach them: ${engine.attachMeshes}.`,
      ];
    case 'Cloth':
      return [
        `Its look: a single-layer mesh (one sheet of faces, no thickness) simulated as cloth, ${loader}.`,
        `Simulate it: ${engine.cloth}.`,
        'If its Files list has a Cloth Mesh (made by Brikstep\'s 3D to cloth tab), use that: it is already one layer, and its vertex colours mark the vertices to pin in white (black is free).',
      ];
    default:
      return [`Its look: ${entity.visualType ? `a ${entity.visualType} entity` : 'see its type'}, ${loader}.`];
  }
}

function levelTask(doc: DesignDocument, level: Level): PlanTask {
  const parent = level.parentId ? doc.levels.find(l => l.id === level.parentId) : undefined;
  const children = doc.levels.filter(l => l.parentId === level.id);
  const music = effectiveMusic(doc, level.id);
  const properties = Object.entries(effectiveProperties(doc, level.id)).map(([k, v]) => `${k}: ${v}`);
  const steps: string[] = [];
  if (children.length > 0) {
    steps.push(`It holds ${children.map(c => c.name).join(', ')}. Build what they share here (music, properties, how to move between them), as a container they are loaded into.`);
  } else {
    steps.push('Build a greybox layout from simple shapes that fits its description, and place the entities it names.');
  }
  steps.push(music ? `Music: "${music}", through the asset loader (silence until it is generated).` : 'It has no music.');
  if (properties.length > 0) { steps.push(`Properties, read from the data files: ${properties.join('; ')}.`); }
  steps.push(parent ? `Make it reachable from ${parent.name}.` : 'Make it reachable from the start of the game (a temporary menu entry is fine).');
  return {
    id: `level-${level.id}`,
    title: `${level.kind ? `${level.kind}` : 'Level'}: ${level.name}`,
    dependsOn: [parent ? `level-${parent.id}` : 'core-loop'],
    read: [{ level: level.id }],
    goal: `${level.name} exists and can be played${parent ? ` inside ${parent.name}` : ''}.`,
    steps,
    doneWhen: ['A test loads it and checks it has what it needs (start point, music name, properties).', 'It can be reached and played.'],
  };
}

function uiTask(doc: DesignDocument, element: UiElement): PlanTask {
  const parent = element.parentId ? doc.ui.find(u => u.id === element.parentId) : undefined;
  const children = doc.ui.filter(u => u.parentId === element.id);
  // Properties are inherited from the elements around it; the nearest one wins.
  const inherited: { [key: string]: string | number } = {};
  for (const item of chainOf(doc.ui, element.id)) { Object.assign(inherited, item.properties ?? {}); }
  const properties = Object.entries(inherited).map(([k, v]) => `${k}: ${v}`);
  const steps: string[] = [];
  steps.push(children.length > 0
    ? `It holds ${children.map(c => c.name).join(', ')}. Build the container and the way to reach each part; the parts are their own tasks.`
    : 'Build it with the UI foundation\'s theme and placeholder images from the asset loader.');
  if (element.visualHints?.length) { steps.push(`Its look: ${element.visualHints.join('; ')}.`); }
  if (properties.length > 0) { steps.push(`Properties: ${properties.join('; ')}.`); }
  steps.push('Connect it to the game: it shows real values and its buttons do what they say (or show "not built yet" when the feature comes later).');
  return {
    id: `ui-${element.id}`,
    title: `UI: ${element.name}`,
    dependsOn: [parent ? `ui-${parent.id}` : 'ui-framework'],
    read: [{ ui: element.id }],
    goal: `${element.name}${element.kind ? ` (${element.kind})` : ''} works as the design document describes it.`,
    steps,
    doneWhen: ['A test opens it (or shows it) and checks what it displays.', 'It can be used with the controls of the game.'],
  };
}

function shorten(text: string): string {
  const first = text.split(/[.:;(]/)[0].trim();
  return first.length > 60 ? `${first.slice(0, 57)}...` : first;
}

/** The headings of the design document a task names, in words: "Entities > Ghoul (a kind of Enemy)". */
function readText(doc: DesignDocument, ref: ReadRef): string {
  if ('field' in ref) {
    const section = GDD_SECTIONS.find(s => s.field?.key === ref.field || s.subfields?.some(f => f.key === ref.field));
    const sub = section?.subfields?.find(f => f.key === ref.field);
    return sub ? `${section!.heading} > ${sub.label}` : section?.heading ?? ref.field;
  }
  const [heading, items, id] = 'entity' in ref ? ['Entities', doc.entities, ref.entity] : 'level' in ref ? ['Levels', doc.levels, ref.level]
    : 'event' in ref ? ['Events', doc.events, ref.event] : 'quest' in ref ? ['Questchains', doc.quests, ref.quest] : ['UI', doc.ui, ref.ui];
  const chain = chainOf(items as { id: string; name: string; parentId?: string }[], id);
  const item = chain[chain.length - 1];
  return chain.length > 1 ? `${heading} > ${item.name} (inside ${chain.slice(0, -1).map(c => c.name).join(' > ')})` : `${heading} > ${item?.name ?? id}`;
}

// ---------------------------------------------------------------------------------------------
// Writing and reading the plan file
// ---------------------------------------------------------------------------------------------

/** What is kept from an earlier plan when it is proposed again. */
interface Kept {
  tasks: Map<string, { status: TaskStatus; notes: string[] }>;
  facts: Map<string, string>;
  /** Tasks added by hand or by the builder (such as bugs found), which Brikstep does not know. */
  extraTasks: string[];
  questions: string;
  notes: string;
}

/**
 * Proposes the plan for a design document. `previous` is the text of the plan file if there is
 * one: each task's status and notes, the filled-in commands, added tasks and the Questions and
 * Notes sections are kept.
 */
export function proposePlan(doc: DesignDocument, gddFileName: string, date: string, previous?: string): string {
  const engine = engineProfile(doc.engine);
  const kept = previous ? readKept(previous) : undefined;
  const milestones = planMilestones(doc);
  const known = new Set(milestones.flatMap(m => m.tasks.map(t => t.id)));
  const out: string[] = [];
  out.push(`# Implementation plan: ${doc.name || 'the game'}`, '');
  out.push(`_Proposed by Brikstep from ${gddFileName} on ${date}. Brikstep can propose it again after the design changes: the Status and Notes of each task, the Project facts, added tasks and the Questions and Notes sections are kept. Other changes to the tasks are replaced._`, '');

  out.push('## How to work on this plan', '');
  PLAN_GUIDELINES.forEach((g, i) => out.push(`${i + 1}. ${g}`));
  out.push('');

  const fact = (name: string, value: string) => `- **${name}:** ${kept?.facts.get(name) ?? value}`;
  out.push('## Project facts', '');
  out.push(
    `- **Design document:** ${gddFileName}`,
    fact('Engine', engine.name + (doc.engine.trim() && engine === GENERIC_ENGINE ? ` (the design document says "${doc.engine.trim()}")` : '')),
    fact('Language', engine.language),
    fact('Tests', engine.tests),
    fact('Test command', engine.testCommand),
    fact('Run command', engine.runCommand),
    fact('Build command', '(filled in by the release-build task)'),
    '- **Generated assets:** assets/<entity id>/ next to the design document, written by Brikstep. Never rename or move them.',
    '',
  );

  let counter = 0;
  for (const milestone of milestones) {
    counter++;
    out.push(`## Milestone ${counter}: ${milestone.title}`, '', milestone.purpose, '');
    milestone.tasks.forEach((task, i) => {
      const state = kept?.tasks.get(task.id);
      out.push(`### ${counter}.${i + 1} ${task.title}`, '');
      out.push(`- **ID:** ${task.id}`, `- **Status:** ${state?.status ?? 'to do'}`);
      const depends = task.dependsOn.filter(d => known.has(d));
      if (depends.length > 0) { out.push(`- **Depends on:** ${depends.join(', ')}`); }
      for (const note of state?.notes ?? []) { out.push(note); }
      out.push('', `**Goal:** ${task.goal}`, '');
      if (task.read.length > 0) { out.push(`**Read in the design document:** ${task.read.map(r => readText(doc, r)).join('; ')}`, ''); }
      out.push('**Steps:**', '', ...task.steps.map((s, n) => `${n + 1}. ${s}`), '');
      out.push('**Done when:**', '', ...task.doneWhen.map(d => `- ${d}`), '');
    });
  }

  // Tasks that were added to an earlier plan (for example bugs found while playing) stay.
  const extra = (kept?.extraTasks ?? []).filter(block => !known.has(blockId(block) ?? ''));
  if (extra.length > 0) {
    out.push('## Added tasks', '', 'Tasks added while building, such as bugs found. Use the same layout as the other tasks.', '');
    extra.forEach(block => out.push(block.trim(), ''));
  }
  out.push('## Questions', '', kept?.questions.trim() || '_Questions about the design document, each with the choice that was made, so the designer can answer them later._', '');
  out.push('## Notes', '', kept?.notes.trim() || '_Anything else worth knowing._', '');
  return out.join('\n');
}

/** A task as read from the plan file. */
export interface PlanEntry {
  id: string;
  title: string;
  status: TaskStatus;
  dependsOn: string[];
  /** The task's whole block of Markdown, from its heading on. */
  block: string;
}

/** Splits text into "## " sections: heading -> lines. */
function sections(text: string): { heading: string; lines: string[] }[] {
  const result: { heading: string; lines: string[] }[] = [];
  for (const line of text.split(/\r?\n/)) {
    const m = /^##\s+(.*)$/.exec(line);
    if (m && !line.startsWith('###')) { result.push({ heading: m[1].trim(), lines: [] }); } else if (result.length > 0) { result[result.length - 1].lines.push(line); }
  }
  return result;
}

/** Splits lines into "### " blocks. */
function blocks(lines: string[]): string[] {
  const result: string[][] = [];
  for (const line of lines) {
    if (/^###\s/.test(line)) { result.push([line]); } else if (result.length > 0) { result[result.length - 1].push(line); }
  }
  return result.map(b => b.join('\n'));
}

function blockId(block: string): string | undefined {
  return /^- \*\*ID:\*\*\s*(.+?)\s*$/m.exec(block)?.[1];
}

function readStatus(block: string): TaskStatus {
  const value = (/^- \*\*Status:\*\*\s*(.+?)\s*$/m.exec(block)?.[1] ?? '').toLowerCase();
  return value.startsWith('done') ? 'done' : value.startsWith('blocked') ? 'blocked' : 'to do';
}

/** Every task in a plan file, in order. */
export function readPlan(text: string): PlanEntry[] {
  const entries: PlanEntry[] = [];
  for (const section of sections(text)) {
    for (const block of blocks(section.lines)) {
      const id = blockId(block);
      if (!id) { continue; }
      entries.push({
        id,
        title: block.split('\n')[0].replace(/^###\s+(\d+\.\d+\s+)?/, '').trim(),
        status: readStatus(block),
        dependsOn: (/^- \*\*Depends on:\*\*\s*(.+?)\s*$/m.exec(block)?.[1] ?? '').split(',').map(s => s.trim()).filter(Boolean),
        block: block.trim(),
      });
    }
  }
  return entries;
}

function readKept(text: string): Kept {
  const kept: Kept = { tasks: new Map(), facts: new Map(), extraTasks: [], questions: '', notes: '' };
  for (const section of sections(text)) {
    if (section.heading === 'Project facts') {
      for (const line of section.lines) {
        const m = /^- \*\*(.+?):\*\*\s*(.*)$/.exec(line);
        if (m && !m[2].startsWith('(fill')) { kept.facts.set(m[1], m[2]); }
      }
    } else if (section.heading === 'Questions') {
      kept.questions = section.lines.join('\n').trim().startsWith('_Questions about') ? '' : section.lines.join('\n');
    } else if (section.heading === 'Notes') {
      kept.notes = section.lines.join('\n').trim() === '_Anything else worth knowing._' ? '' : section.lines.join('\n');
    } else if (section.heading === 'Added tasks') {
      kept.extraTasks.push(...blocks(section.lines));
    }
    for (const block of blocks(section.lines)) {
      const id = blockId(block);
      if (!id) { continue; }
      kept.tasks.set(id, { status: readStatus(block), notes: block.split('\n').filter(l => /^- \*\*Notes:\*\*/.test(l)) });
    }
  }
  // Facts that are Brikstep's own (not filled in by the builder) are proposed fresh.
  kept.facts.delete('Design document');
  kept.facts.delete('Generated assets');
  return kept;
}

/** The first task that is to do and whose dependencies are all done; undefined when there is none. */
export function nextTask(entries: PlanEntry[]): PlanEntry | undefined {
  const status = new Map(entries.map(e => [e.id, e.status]));
  return entries.find(e => e.status === 'to do' && e.dependsOn.every(d => !status.has(d) || status.get(d) === 'done'));
}

/**
 * The prompt for a builder model, for one task: the guidelines, the project facts, the task, and
 * the parts of the design document it names, copied in so the model needs nothing else.
 */
export function taskPrompt(planText: string, entry: PlanEntry, doc: DesignDocument, planFile: string, gddFile: string): string {
  const facts = sections(planText).find(s => s.heading === 'Project facts')?.lines.join('\n').trim() ?? '';
  const task = planMilestones(doc).flatMap(m => m.tasks).find(t => t.id === entry.id);
  const excerpts = (task?.read ?? []).map(ref => excerpt(doc, ref)).filter(Boolean);
  return [
    `You are building a game in this repository, one task at a time, following the implementation plan in ${planFile}.`,
    '',
    '## How to work',
    '',
    ...PLAN_GUIDELINES.map((g, i) => `${i + 1}. ${g}`),
    '',
    '## Project facts',
    '',
    facts,
    '',
    '## Your task',
    '',
    entry.block,
    '',
    ...(excerpts.length > 0 ? [`## From the design document (${gddFile})`, '', ...excerpts, ''] : []),
    // Linked files are the art, models, music and level files that already exist for these items.
    ...(excerpts.some(e => /^#### (Files|3D models|Generated sounds)$/m.test(e)) ? [
      `The files listed under "Files", "3D models" and "Generated sounds" already exist: use them instead of making placeholders. Their paths are relative to the folder of ${gddFile}.`, ''] : []),
    `When you are done, update this task in ${planFile} (Status and Notes), commit, and report in a few sentences what you did and what the tests show.`,
  ].join('\n');
}

/** The text of the design document a task names. */
function excerpt(doc: DesignDocument, ref: ReadRef): string {
  if ('field' in ref) {
    const value = getField(doc, ref.field);
    const text = Array.isArray(value) ? value.map(v => `- ${v}`).join('\n') : value.trim();
    return text ? `### ${readText(doc, ref)}\n\n${text}` : '';
  }
  if ('entity' in ref) {
    return chainOf(doc.entities, ref.entity).map(e => {
      const copy = structuredClone(e);
      delete copy.conceptArt;
      copy.models = copy.models?.filter(m => m.chosen);   // of the generated models, only the chosen one is for the game
      // The same for sounds, and without the prompts they were made from.
      copy.sounds = copy.sounds?.map(s => ({ name: s.name, files: s.files.filter(f => f.chosen) })).filter(s => s.files.length > 0);
      return serializeEntity(copy);
    }).join('\n\n');
  }
  if ('level' in ref) { return chainOf(doc.levels, ref.level).map(serializeLevel).join('\n\n'); }
  if ('event' in ref) { return serializeEvent(doc.events.find(e => e.id === ref.event)!); }
  if ('quest' in ref) { return chainOf(doc.quests, ref.quest).map(serializeQuest).join('\n\n'); }
  return chainOf(doc.ui, ref.ui).map(serializeUiElement).join('\n\n');
}
