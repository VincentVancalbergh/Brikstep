/**
 * The Agent Skills Brikstep writes for other AI assistants (Claude Code, GitHub Copilot and any
 * other tool that reads skills): folders with a SKILL.md file that teach an assistant how to
 * edit a design document and help with the workflows without breaking Brikstep's parser.
 *
 * A skill is a folder: SKILL.md starts with a short header (its name, and a description that tells
 * the assistant when to use it), followed by instructions. Each skill here also gets a copy of the
 * checker script (scripts/check-gdd.js, built from src/tools/checkGdd.ts), so the assistant can
 * check its own edits with Brikstep's real parser.
 *
 * The texts are built from the same lists the parser and the UI use (sections, sub-headings,
 * visual types, operations, workflow markers), so a skill written by a newer Brikstep always
 * matches that Brikstep's format.
 *
 * This file does not import VS Code, so it is unit tested.
 */

import { createEmptyDesign, VISUAL_TYPES, FILE_TYPES, EVENT_TRIGGERS, QUEST_PRESENTATIONS } from '../model/designDocument';
import { GDD_SECTIONS } from '../model/fields';
import { serializeGdd, UNTITLED } from '../gdd/markdown';
import { OPERATION_LABELS } from '../ai/operations';
import { IMAGE_OPERATION_LABELS, IMAGE_STEP_IO } from '../ai/imageOperations';
import { INPUT_TITLES } from '../ai/customWorkflow';
import { IMPORT_NOTES_HEADING } from '../gdd/importPrompt';
import { PLAN_GUIDELINES } from '../plan/implementationPlan';

/** One file of a skill, relative to the skills folder: "brikstep-design-document/SKILL.md". */
export interface SkillFile {
  path: string;
  content: string;
}

export const SKILL_NAMES = ['brikstep-design-document', 'brikstep-workflows'] as const;

/** Where the checker script goes inside each skill folder. */
export const CHECKER_PATH = 'scripts/check-gdd.js';

/** The SKILL.md files. The checker script is added by the caller, which knows where it is built. */
export function skillFiles(): SkillFile[] {
  return [
    { path: `${SKILL_NAMES[0]}/SKILL.md`, content: designDocumentSkill() },
    { path: `${SKILL_NAMES[1]}/SKILL.md`, content: workflowsSkill() },
  ];
}

/** The header every SKILL.md starts with. */
function header(name: string, description: string): string {
  return ['---', `name: ${name}`, `description: ${description}`, '---', ''].join('\n');
}

const GENERATED = '_Written by Brikstep (AI models tab, "Create AI skills"). Create them again after updating Brikstep, so they match its format._';

/** How to run the checker from the project folder. */
function checkCommand(skill: string, file: string): string {
  return `node <skills folder>/${skill}/${CHECKER_PATH} ${file}`;
}

/** A small document that shows every part of the format. */
function exampleDocument(): string {
  const doc = createEmptyDesign();
  doc.name = 'Slime Kingdom';
  doc.pitch = 'A slime absorbs what it touches and builds a kingdom from it.';
  doc.designPillars = ['Readable difficulty', 'Exploration over combat'];
  doc.genre = '2D platformer';
  doc.ui = [
    { id: 'main-menu', name: 'Main menu', kind: 'Menu', description: 'The first screen: start, continue, options, quit.' },
    { id: 'start-button', name: 'Start button', parentId: 'main-menu', kind: 'Button', visualHints: ['Green, slime-shaped'] },
    { id: 'hud', name: 'HUD', kind: 'HUD' },
    { id: 'health-bar', name: 'Health bar', parentId: 'hud', kind: 'HUD element', properties: { Position: 'top left' } },
  ];
  doc.levels = [
    { id: 'forest', name: 'Forest', kind: 'Region', music: 'Calm woodwinds', properties: { Climate: 'damp' } },
    { id: 'clearing', name: 'Clearing', parentId: 'forest', kind: 'Area', description: 'A sunny glade with the first save point.' },
    { id: 'cave', name: 'Cave', parentId: 'clearing', kind: 'Room', music: 'Dripping water', properties: { Light: 'dark' } },
  ];
  doc.entities = [
    { id: 'enemy', name: 'Enemy', description: 'Anything that hurts the slime.', visualHints: [], animations: ['hurt', 'die'], soundEffects: [], mechanics: { HP: 10, damage: 1 } },
    { id: 'bat', name: 'Cave bat', parentId: 'enemy', visualType: '2D sprite (image to video)', description: 'Swoops at the slime in dark rooms.',
      visualHints: ['Purple wings', 'Glowing eyes'], animations: ['fly', 'swoop'], soundEffects: ['screech'], mechanics: { HP: 4, speed: 'fast' },
      files: [{ name: 'Old bat sprite', type: 'Sprite Sheet', path: '../old-art/bat sheet.png' }],
      conceptArt: {
        prompts: [{ value: 'a small purple cave bat with glowing eyes, game concept art', chosen: true }, { value: 'a cute bat', chosen: false }],
        conceptImages: [{ value: 'assets/bat/concept-1734000000000-42.png', chosen: true }],
        crop: { x: 40, y: 32, width: 400, height: 520 },
        tPoses: [],
      } },
  ];
  doc.events = [
    { id: 'cave-discovered', name: 'Cave discovered', trigger: 'Area discovered: Cave' },
    { id: 'bat-dies', name: 'Cave bat dies', trigger: 'Entity dies: Cave bat' },
  ];
  doc.quests = [
    { id: 'cave-trouble', name: 'Cave trouble' },
    { id: 'find-the-cave', name: 'Find the cave', parentId: 'cave-trouble', presentedBy: 'Added to the quest log immediately', endsOn: 'cave-discovered',
      startText: 'Something screeches below the clearing.', objectives: ['Find the cave'], rewards: { XP: 20 } },
    { id: 'silence-the-bat', name: 'Silence the bat', parentId: 'cave-trouble', availableOn: 'cave-discovered', presentedBy: 'Popped up', endsOn: 'bat-dies',
      startText: 'There it is again. Make it stop.', progressionText: 'The bat still screeches.', objectives: ['Defeat the cave bat'], completionText: 'Silence, at last.',
      eventEffects: ['bat-dies: play the falling animation', 'bat-dies: music fades out'], rewards: { XP: 50, Items: 'Bat wing', Currency: '10 gold' } },
  ];
  return serializeGdd(doc);
}

function designDocumentSkill(): string {
  const sections = GDD_SECTIONS.map(s => {
    if (s.field) { return `- \`## ${s.heading}\`: ${s.field.kind === 'list' ? 'a list' : 'free text'}. ${s.field.hint}`; }
    if (s.subfields) {
      return `- \`## ${s.heading}\`: no text of its own, only these sub-headings:\n${s.subfields.map(f => `  - \`### ${f.label}\`: ${f.kind === 'list' ? 'a list' : 'free text'}. ${f.hint}`).join('\n')}`;
    }
    return `- \`## ${s.heading}\`: the ${s.tree === 'ui' ? 'UI' : s.tree === 'quests' ? 'questchains' : s.tree} tree (see below).`;
  }).join('\n');

  return header('brikstep-design-document',
    'Read and edit a Brikstep game design document (a *.gdd.md file) without breaking its format. Use whenever you create, change, restructure or review a .gdd.md file, or add UI elements, levels, entities, mechanics, events, quests or other design content to it.') + `
# Editing a Brikstep game design document

A Brikstep game design document (GDD) is a Markdown file whose name ends in \`.gdd.md\`. The Brikstep VS Code extension shows it as a form (the Game Design tab) and reads it with a strict parser. When the parser cannot read the file, the form shows nothing but the error, so **every edit must keep the format below exactly**. The parser never drops anything silently: what it does not understand is an error, with a line number.

${GENERATED}

## Always check your edit

After every change, run Brikstep's own parser on the file:

\`\`\`
${checkCommand('brikstep-design-document', 'path/to/game.gdd.md')}
\`\`\`

\`<skills folder>\` is the folder this skill is in (for example \`.claude/skills\`). The script needs only Node.js. It prints \`OK\` with a short summary, or \`file:line: what is wrong\` and exits with code 1. Fix every error before you finish.

If the document is open in VS Code with unsaved changes, ask the user to save it first, so your edit and theirs do not overwrite each other.

## Layout

The file starts with one title line, \`# <game name>\` (\`# ${UNTITLED}\` when the game has no name yet). Then come these \`## \` sections, **in this order and spelled exactly like this** (upper and lower case do not matter). Each appears at most once; a section may be left out or left empty.

${sections}

Any other \`## \` section (for example \`## Notes\`) is allowed: Brikstep keeps it unchanged at the end of the file. Use one for information that fits nowhere else, rather than bending a known section. A \`## ${IMPORT_NOTES_HEADING}\` section holds lines an import could not place; moving them to the right places and then deleting the section is a welcome clean-up.

### Text and lists

- **Free text:** ordinary paragraphs. A line may not start with \`#\` (it would become a heading); write \`\\#\` instead. Headings inside free text are not allowed.
- **Lists:** only \`- item\` bullets, one item per bullet. A line that is not a bullet continues the bullet above it. Text before the first bullet is an error.
- No text directly under a section that only has sub-headings (such as \`## Genre, audience and tone\`).

## UI, levels, entities, events and questchains: trees

The UI, the levels, the entities, the events and the questchains are trees stored the same way: one \`### <name>\` heading per item, listed one after another under \`## UI\`, \`## Levels\`, \`## Entities\`, \`## Events\` or \`## Questchains\`, never nested deeper. The tree is made with properties right under the heading:

- \`- **ID:** <id>\`: required and unique within its tree. Use lowercase words joined by hyphens (\`cave-bat\`).
- \`- **Parent:** <id of another item in the same tree>\`: leave it out for an item at the top. The parent must exist, and an item may not end up inside itself.
- The order in the file is the order in the tree: write a parent before its children, and children in the order they should appear.

**Do not change the ID of an existing item unless the user asks**: other items refer to it, and Brikstep stores generated files in \`assets/<entity id>/\`. Rename with the heading text instead. When the user does ask, give every item whose Parent is the old ID the new one too, for an event change it in every quest that names it, keep the ID unique in its tree, and, for an entity with generated files, rename its folder \`assets/<old id>/\` to \`assets/<new id>/\` (with \`git mv\` when Git tracks the files) and change the paths under its Concept art, 3D models and Files to match. Easier: ask the user to change the ID in Brikstep's Game Design tab, which does all of this. IDs are lower-case words joined by hyphens, at most 60 characters.

### A UI element

Every menu, screen, HUD part, button, panel or icon of the game is its own UI element, so each can be designed and generated separately. Parts go inside what holds them: buttons inside their menu, the health bar inside the HUD.

- Properties (only these): \`ID\`, \`Parent\`, \`Kind\` (free words, such as Menu, HUD element or Button).
- Optional sub-headings (only these, in this order, each at most once): \`#### Description\` (free text), \`#### Visual hints\` (a list) and \`#### Properties\` (\`- name: value\` bullets, such as \`- Position: top left\`) and \`#### Files\` (see Files below). Properties are inherited from the elements around it.

### A level

A level is any place: a world, a continent, a city, a house, a room... Places inside other places use Parent, as deep as needed.

- Properties (only these): \`ID\`, \`Parent\`, \`Kind\` (free words, such as City or Room), \`Music\`.
- Optional sub-headings (only these, each at most once): \`#### Description\` (free text), \`#### Properties\` (\`- name: value\` bullets, such as \`- Climate: cold\`) and \`#### Files\` (see Files below).
- A place without Music plays the music of the nearest place around it that has some. Properties are inherited from the places around it; a place overrides one by giving it again.

### An entity

Every character, enemy, item and object.

- Properties (only these): \`ID\`, \`Parent\`, \`Type\`. The type must be one of: ${VISUAL_TYPES.map(v => `\`${v}\``).join(', ')}. \`None\` marks a grouping entry (such as "Enemies") that is never generated and only holds what the entities inside it share. Older files call the Type \`Visual type\`; Brikstep still reads that and writes \`Type\`.
- 3D types: \`3D\` is one mesh; \`Composite 3D\` is several meshes that stay separate and are attached to each other in the engine; \`Cloth\` is a single-layer mesh the engine simulates as cloth. The \`3D\`, \`Composite 3D\` and \`Cloth\` entities directly inside a \`3D\` or \`Composite 3D\` entity are its parts, not kinds of it: a \`3D\` entity's final mesh is its parts merged into one, a \`Composite 3D\` entity's look is its parts attached in the engine. The parts' order matters: the first part carries the base skeleton and each next part attaches to the skeleton built so far. So a base entry whose children are kinds of it (such as "Monsters" holding "Wolf" and "Skeleton") must be \`None\`, not \`3D\`.
- Sub-headings, in this order: \`#### Description\` (free text), \`#### Visual hints\`, \`#### Animations\`, \`#### Sound effects\` (lists), \`#### Mechanics\` (\`- name: value\` bullets; numbers are written plainly, such as \`- HP: 100\`).
- An entity inherits the mechanics of its parents and overrides one by giving it again.
- \`#### Mechanics\` holds only \`- name: value\` bullets. Rules, phases, tables and other explanation of how an entity works go in its \`#### Description\`.
- An optional \`#### Files\` after Mechanics (see Files below).
- \`#### Concept art\` and, after it, \`#### 3D models\` and \`#### Generated sounds\` are written by Brikstep's Concept art, 3D Entities and Sound Effects workflows; see the brikstep-workflows skill before touching them.

### An event

Something that happens in the game and that quests react to.

- Properties (only these): \`ID\`, \`Parent\` (only to group events), \`Trigger\` (free words saying what makes it happen, such as ${EVENT_TRIGGERS.map(t => `\`${t.trim()}${t.endsWith(' ') ? ' ...' : ''}\``).join(', ')}).
- No sub-headings.

### A questchain and its quests

Both are \`### \` headings under \`## Questchains\`. An item without a Parent is a questchain: it has only an \`ID\`. An item whose Parent is a questchain is a quest of it. A quest always needs a Parent, and that Parent is always a questchain, never another quest. A quest that stands alone gets a questchain of its own. The order of the quests is their order in the chain.

- Properties of a quest (only these): \`ID\`, \`Parent\`, \`Available on\` (the ID of the event that makes it available), \`Presented by\` (free words, such as ${QUEST_PRESENTATIONS.map(t => `\`${t.trim()}${t.endsWith(' ') ? ' ...' : ''}\``).join(', ')}), \`Ends on\` (the ID of the event that ends it).
- Optional sub-headings of a quest (only these, in this order, each at most once): \`#### Start text\`, \`#### Progression text\` (free text), \`#### Objectives\` (a list), \`#### Completion text\` (free text), \`#### Event effects\` (a list) and \`#### Rewards\` (\`- name: value\` bullets, such as \`- XP: 100\`, \`- Items: Bat wing\` or \`- Currency: 10 gold\`).
- Each event effect is \`- event-id: what happens\`: an animation, sound, music, voice line, cutscene and so on. Repeat the event ID on another bullet when it sets off more than one thing.
- To let one quest lead to the next, end the first on an event and make the next one available on that same event.
- Add the event under \`## Events\` when a quest needs one that is not there. The parser does not check that a named event exists, so check that yourself.

### Files

A UI element, level or entity can list files made for it (for example concept images or models made before the project used Brikstep) under \`#### Files\`, one bullet each: \`- [name](path) (type)\`, such as \`- [Front view](assets/slime/front.png) (Concept)\`.

- The path is relative to the design document's folder, with forward slashes (\`../art/logo.png\` is fine); only a file on another drive gets a full path. A path with spaces or brackets is wrapped in \`<...>\`: \`[Old model](<art/old slime.blend>)\`.
- The type is free words, usually one the generation workflows use: ${FILE_TYPES.all.join(', ')} for every item; ${FILE_TYPES.entity3d.join(', ')} for 3D, Composite 3D and Cloth entities, plus ${FILE_TYPES.cloth.join(", ")} for Cloth entities; ${FILE_TYPES.entity2d.join(', ')} for 2D entities; ${FILE_TYPES.level.join(', ')} for levels; ${FILE_TYPES.ui.join(', ')} for UI elements. \`(type)\` may be left out.
- The name may be empty (\`[]\`); \`[\` and \`]\` inside it are written \`\\[\` and \`\\]\`.
- When the user asks to link existing files, check that each file exists before listing it.

## Example

\`\`\`markdown
${exampleDocument().trim()}
\`\`\`

## Things that break the parser

- A \`## \` heading misspelled or in the wrong order, a section twice, or a \`### \` heading under a section that does not have it.
- Nesting UI elements, levels, entities, events or quests as \`#### \` headings instead of using Parent.
- Two items with the same ID, a Parent that does not exist, or a loop of parents.
- A quest without a Parent, or with another quest as its Parent.
- Any property other than the ones listed (put extra information in the description instead).
- A mechanic or a level or UI property without \`name: value\`.
- Text directly under \`## UI\`, \`## Levels\` or \`## Entities\`, or under a heading that only takes sub-headings.
- More than one ticked \`[x]\` in one concept art list, among the 3D models or among the sounds of one sound effect.
`;
}

function workflowsSkill(): string {
  const operations = Object.entries(OPERATION_LABELS).map(([key, label]) => `\`${key}\` (${label})`).join(', ');
  const imageSteps = Object.entries(IMAGE_OPERATION_LABELS).map(([key, label]) => {
    const io = IMAGE_STEP_IO[key as keyof typeof IMAGE_STEP_IO];
    const inputs = [...io.needs.map(i => `${i} (needed)`), ...io.optional.map(i => `${i} (optional)`)].join(', ');
    return `- \`${key}\`, ${label}: fills in ${inputs}; makes ${{ mesh: 'a 3D model (Save GLB node)', image: 'an image (Save Image node)', sound: 'a sound (Save Audio node)' }[io.produces]}.`;
  }).join('\n');

  return header('brikstep-workflows',
    "Help with the Brikstep workflows of a game project: building the game from its implementation plan (*.plan.md), the concept art pipeline's prompts and choices in a .gdd.md file, merge proposals from GDD Import (*.merge.json), custom ComfyUI workflows, texturing results, 3D models, cloth meshes, sound effects and Brikstep's AI model settings. Use when the user works with Brikstep and asks for help with any of these.") + `
# Helping with the Brikstep workflows

Brikstep is a VS Code extension that takes a game from a design document to assets. The design document (\`*.gdd.md\`) is the centre of everything; its format is described in the **brikstep-design-document** skill, which you must follow for every edit of a \`.gdd.md\` file. Brikstep itself runs the AI models and ComfyUI; your part is the text the user reviews and steers.

${GENERATED}

Check every file you change with Brikstep's parser:

\`\`\`
${checkCommand('brikstep-workflows', 'path/to/game.gdd.md')}
${checkCommand('brikstep-workflows', 'path/to/game.import-2026-01-01-1200.merge.json')}
\`\`\`

## Files of a project

- \`<game>.gdd.md\`: the design document.
- \`assets/<entity id>/\`: files Brikstep generated for an entity: \`concept-<time>-<seed>.png\`, \`tpose-<time>-<seed>.png\`, \`model-<time>-<seed>.glb\` (a 3D model, with a preview picture of the same name next to it), \`textured-<time>-<seed>.glb\`, \`cloth-<time>.glb\` and \`.blend\` (single-layer cloth meshes from the 3D to cloth tab), \`sound-<name>-<time>-<seed>.wav\`. Never rename or move them yourself: the design document refers to them by path. Brikstep renames the folder when the entity's ID is changed in the Game Design tab.
- \`<game>.import-<date>-<time>.merge.json\`: merge proposals written by GDD Import.
- \`comfyui/*.json\` (by convention): custom ComfyUI workflows.
- \`.vscode/settings.json\`: Brikstep's AI model choices.

## Concept art pipeline

Per entity, the design document keeps the pipeline's results under \`#### Concept art\`:

\`\`\`markdown
#### Concept art

##### Prompts

- [x] a small purple cave bat with glowing eyes, game concept art
- [ ] a cute bat

##### Concept images

- [x] ![Concept 1](assets/bat/concept-1734000000000-42.png)

##### Crop

- **Area:** 40, 32, 400, 520

##### T-poses

- [ ] ![T-pose 1](assets/bat/tpose-1734000000500-7.png)
\`\`\`

- **Prompts** are the image prompts the next step uses. You can help here: write better prompts as new \`- [ ] ...\` items (one line each), or tick the one to use with \`[x]\`. At most one item per list is ticked. When the user typed or edited the prompt in the tab, it stands before the list as \`- **Prompt:** ...\`; that text is used instead of the ticked item, so change or remove that line when the ticked item should be used.
- **Concept images** and **T-poses** list files Brikstep generated, and linked files (from the entity's \`#### Files\`) the user chose in the Concept art tab. Only tick or untick them (\`[x]\` / \`[ ]\`) when the user asks; never add, invent or edit image paths. A path with spaces is written as \`![label](<path with spaces.png>)\`.
- **Crop** is the rectangle around the figure in the chosen concept image (x, y, width, height in whole pixels); the T-pose step starts from it.
- To offer an existing picture or prompt to the pipeline, link it under the entity's \`#### Files\` with the type Concept, Cropped Concept, T-Pose or Prompt (a text file holding the prompt); the Concept art tab then offers it as an option.
- The 3D Entities tab makes 3D models from the chosen T-pose. They are listed under the entity's own heading \`#### 3D models\`, after its concept art, as links: \`- [x] [Model 1](assets/knight/model-1734000001000-9.glb)\`. The same rules hold: at most one is ticked, and paths are never invented or edited.
- The Sound Effects tab makes sounds for the names in an entity's \`#### Sound effects\` list. They are under \`#### Generated sounds\`, the entity's last heading, with a \`##### <name>\` for each sound effect (the same name as in the list): \`- **Prompt:** ...\` (what is heard, on one line), \`- **Seconds:** 2\`, and then the sounds as \`- [x] [Sound 1](assets/knight/sound-jump-1734000001000-9.wav)\`. You can help by writing prompts; the same rules hold for the files. When you rename a sound effect in the list, rename its \`#####\` heading too.
- A good image prompt describes one figure, full body, on a plain background, with the entity's visual hints, and leaves out game mechanics.

## Implementation plan (building the game)

Brikstep's Development menu proposes \`<game>.plan.md\` next to the design document: the game split into small tasks, in milestones (foundation, first playable, systems, entities, levels, UI, rules, finish), each with an ID, a Status (\`to do\`, \`done\` or \`blocked\`), \`Depends on\`, steps and "Done when" checks. When you build the game from it, follow its "How to work on this plan" section exactly. In short:

${PLAN_GUIDELINES.map(g => `- ${g}`).join('\n')}

Keep the plan's layout: Brikstep reads the \`- **ID:**\`, \`- **Status:**\`, \`- **Depends on:**\` and \`- **Notes:**\` lines, the "Project facts", and the "Added tasks", "Questions" and "Notes" sections, and keeps them when it proposes the plan again. Add new tasks (such as bugs found) under "## Added tasks", with their own ID and Status.

## Merge proposals (GDD Import)

GDD Import does not change the design document directly. It writes a merge proposal next to it, which the user reviews in Brikstep's merge proposal editor and applies with **Apply**. The file is JSON:

\`\`\`json
{
  "format": "brikstep-merge-proposal",
  "version": 1,
  "document": "game.gdd.md",
  "created": "...",
  "sources": [{ "file": "notes/story.md" }],
  "notes": [],
  "sections": [
    { "key": "tone", "kind": "text", "group": "Genre, audience and tone", "label": "Tone",
      "current": "Grim", "imported": [{ "source": 0, "value": "Bleak" }], "proposed": "Grim" }
  ]
}
\`\`\`

- Only ever change the \`proposed\` values. Never change \`current\`, \`imported\`, \`key\`, \`kind\` or \`sources\`, and never set \`applied\`: the user applies the proposal in Brikstep.
- What \`proposed\` holds depends on \`kind\`: \`text\` and \`name\` are plain text; \`list\` is one item per line (no bullets); \`level\` and \`entity\` are one \`### \` block exactly as in the design document; \`extra\` is a whole \`## \` section. An empty \`proposed\` level or entity is not added (or is removed, if it exists).
- Keep the IDs and Parents in level and entity blocks as they are, unless the user asks to move an item.
- An applied proposal (with an \`applied\` date) is history: do not edit it.

## Custom ComfyUI workflows

Each ComfyUI step can run a workflow the user made in ComfyUI instead of Brikstep's built-in one. It must be saved with ComfyUI's **Workflow > Export (API)**, which writes \`{ "<node id>": { "class_type": ..., "inputs": {...}, "_meta": { "title": ... } } }\`. Brikstep fills in the inputs before each run:

- \`{{prompt}}\`, \`{{image}}\` or \`{{mesh}}\` inside a text input is replaced by the value.
- A node titled ${Object.values(INPUT_TITLES).map(t => `"${t}"`).join(', ')} gets the prompt, the input image, the 3D model, the crop rectangle (x, y, width, height), or the length of the sound in seconds.
- Every \`seed\` and \`noise_seed\` input gets a new random number per run.
- The result is what the workflow's Save Image (images), Save GLB (3D models) or Save Audio (sounds) node writes.

The steps:

${imageSteps}

When you edit such a JSON file, keep it valid JSON in the API format, keep the node titles above, and keep links as \`["<node id>", <output index>]\`.

## AI model settings

Brikstep's AI model choices are VS Code settings, normally in the project's \`.vscode/settings.json\`, and are set in Brikstep's AI models tab:

- \`brikstep.operations\`: for each text operation (${operations}), \`{ "provider": ..., "model": ... }\`.
- \`brikstep.imageOperations\`: for each ComfyUI step (${Object.keys(IMAGE_OPERATION_LABELS).map(k => `\`${k}\``).join(', ')}), \`{ "provider": "comfyui", "model": "<model file>", "workflow": "<optional path to a custom workflow, relative to the project>" }\`.

Prefer to let the user change these in the AI models tab; edit the JSON only when asked, and keep it valid.
`;
}
