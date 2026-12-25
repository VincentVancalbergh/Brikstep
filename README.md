# Brikstep

Brikstep is a Visual Studio Extension that helps someone making a game build the game itself. It starts with a complete design document, which takes the scattered decisions behind a game and organizes them into one structured, reviewable plan, from the core mechanics to the final store page. From there, Brikstep helps build every part of the game using LLMs, while keeping the user in the loop and in control.

## Purpose

Game projects often start with an idea and a lot of unstructured notes. The first step is to guide the maker through turning that into a full design document by isolating each area a game needs and capturing it in a consistent form. Brikstep then helps build each of those parts with LLM assistance, and the user reviews, chooses and directs every step:

- **Mechanics**: the core rules and systems that make up gameplay, separated out so each one can be defined, tested and revised on its own.
- **Levels**: the structure, progression and content of each level or stage.
- **Entities**: the characters, enemies, items and objects in the game, with their behaviour and properties.
- **Animations**: the animation needs for each entity and interface element.
- **Sound effects and music**: the audio the game requires, and where and when it plays.
- **Concept art**: the visual direction, reference material and concept pieces.
- **2D and 3D models**: the models and assets the game needs, and their specifications.
- **Development**: developing the actual game
- **Deployment**: the platforms the game ships on and how it gets there.
- **Steam page setup**: the material and settings needed to publish and present the game on Steam.
- **Website**: the game's website and what it needs to communicate.
- **Other production needs**: anything else a complete design document should cover.

The goal is a supporting the person with a great idea in every way to reaching a completed and published game.

## Installation

1. Download the newest `brikstep-<version>.vsix` from the [Releases page](https://github.com/V-Kwadraat/Brikstep/releases).
2. In VS Code, open the Extensions view, click the `...` menu at its top and choose *Install from VSIX...*.

VS Code does not update an extension that was installed from a file by itself, so repeat these steps for a newer version.

**How releases are made:** every Sunday, GitHub builds and tests Brikstep and publishes a release with the installer, but only when something was committed to `main` since the last release. The same installer then goes to the Visual Studio Marketplace (publisher `v-kwadraat`), which accepts it because of a Trusted Publishing policy for this repository and job, so no password or token is stored. The job is `.github/workflows/weekly-release.yml`. *Run workflow* on the repository's Actions page starts it right away, with the same rule. Each release raises the last version number by one; for a bigger step, change the version in `package.json`. `npm run package` builds an installer on your own computer.

## AI Models

Brikstep supports both local and hosted AI models. The user controls, for each operation, which model performs it and where that model is located.

The choices are saved in the project's `.vscode/settings.json` (settings `brikstep.operations` for text models and `brikstep.imageOperations` for image models), so they are kept with the game and tracked by Git. Without an open folder they are saved in the user's VS Code settings.

The choices are made in the **AI models** tab, first in the Brikstep side bar because the models are best set up before anything else. It is a tab of its own, apart from the Game Design tab, because the choices are settings and not part of the design document: a change is saved at once, and the tab never shows the unsaved-changes mark that the design document gets. The Ollama and ComfyUI addresses (`brikstep.ollamaHost`, `brikstep.comfyuiHost`) are ordinary VS Code settings and can be set for the user or per project.

- **Skills for AI assistants:** *Create AI skills…* in the AI models tab writes Agent Skills into the project, for the assistants the user picks: Claude Code (`.claude/skills`), GitHub Copilot (`.github/skills`) or any other folder. An assistant that reads them can edit the design document and help with the workflows without breaking the Game Design tab:
  - `brikstep-design-document` describes the exact format of a `.gdd.md` file (sections, the UI, level and entity trees, what breaks the parser), with an example document.
  - `brikstep-workflows` describes the concept art pipeline's prompts and choices, merge proposals, custom ComfyUI workflows, the assets folders and the AI model settings.
  - Each skill holds `scripts/check-gdd.js`, Brikstep's own parser as a script that needs only Node.js: `node check-gdd.js game.gdd.md` (or a `.merge.json` proposal) prints OK or the line and the problem. It also reports a `## ` heading that looks like a misspelled Brikstep section.
  - The texts are generated from the same lists the parser uses, so creating them again after updating Brikstep keeps them in step. Skills that are already there are only replaced after a confirmation.

### Local

Local models run on hardware the user controls.

- **Same machine or another machine:** local models can run on the same computer as Brikstep, or on another machine the user controls, such as an LM Studio server on the local network. Brikstep connects to that machine to run the model. Ollama is used to interact with the LLM.
- **Visual models run in ComfyUI:** image and 3D models, such as those in the Description-to-3D-model pipeline, are run using ComfyUI. Brikstep sends workflows to a ComfyUI server, on the same machine or another one, and collects the generated images and models. The AI models tab lists each ComfyUI step (concept art, T-pose, 3D model, texturing, sound effect) with ComfyUI as its only provider, since Ollama runs text models; the user picks the model file for each step from the files installed in ComfyUI's model folders, and Brikstep checks that the file exists before a step runs. The model dropdowns list every file in the step's ComfyUI folder. Links next to the image models open ComfyUI's web page and each step's model folder. A Start ComfyUI button starts ComfyUI on this computer in a VS Code terminal (it is disabled when the ComfyUI address points at another computer); Brikstep works out the start command from the installation folder (setting `brikstep.comfyuiFolder`, asked the first time and kept in the user's settings), or uses a custom command (`brikstep.comfyuiStartCommand`).
- **Per-action model choice:** the user selects which local model handles each action (for example, drafting mechanics, generating level descriptions, or writing store copy), so different tasks can use different models.
- **VRAM-aware suggestions:** Brikstep detects the available GPU memory and offers several model recommendations that fit it, so the user can pick a suitable model without researching hardware requirements first.
- **Live load view:** Brikstep shows the current GPU load and which models will fit alongside it, so the user can judge whether a model fits the workload they expect during processing.

### Hosted

Hosted models are run by external providers. As with local models, the user chooses per operation whether to use one.

Brikstep interacts with hosted AI coding tools and models using their respective CLI:

- **Claude Code** (Anthropic): supported. Brikstep runs the `claude` program in print mode with all of its tools turned off, so Claude only writes text and cannot read or change files or run commands. The prompt goes in through standard input, and the answer streams back so progress shows while Claude writes; Cancel stops it. Claude uses the account `claude` is signed in to (run `claude` once in a terminal to sign in). The model dropdown lists Claude Code's models (`sonnet`, `opus`, `haiku`, `fable`) with the full model name each stands for; models the signed-in plan does not include are greyed out, with Claude Code's reason as the tooltip. Claude Code has no command that lists them, so Brikstep asks each model for a one-word reply the first time an operation uses Claude Code (and again on Refresh models): a refused model costs nothing, the others use a tiny amount of usage. Because Claude reads far more at once than a local model, a long design document is imported in one part instead of several.
- **Codex** (OpenAI)
- **Copilot** (Microsoft)
- **Gemini** (Google)
- **Ollama** Cloud

## Target platform

Brikstep primarily targets Windows. The app, its user interface and its tooling are built and tested for Windows first. But where possible, a multi-platform approach is taken.

## User interface

Brikstep has a graphical user interface for the maker. The user creates, opens, edits and saves a design document through the UI, without needing to edit files or use the command line. The UI covers every section of the design document, starts from a preset, lets the user pick the model for each AI operation, and exports the finished document as Markdown.

The UI is built as a menu in the Primary Side Bar and multiple focus areas in the center.

- **The side bar is only a menu:** the Brikstep side bar lists the workflows of Brikstep the user can open. It does not contain their UI itself.
- **Each part opens in the center:** clicking an option opens that part as its own editor tab in the center of VS Code, so the user has plenty of screen space. Each part opens in a separate tab, so they can be used side by side.

In the Brikstep Side bar the user can open the following workflows:
- AI models (see AI Models)
- Game Design UI (see Game Design section)
- Concept art (see Description-to-concept-art pipeline)
- 3D Entities (see Concept-art-to-3D-model pipeline)
- Texturing (see Texturing)
- 3D to cloth (see 3D to cloth)
- Rigging (see Rigging; done in the separate Rigstep app)
- 2D Entities (see Concept-art-to-2D pipeline)
- Level(area)s (see Concept-art-to-level(-area) pipeline)
- Music (see Music generation)
- Sound Effects (see Sound Effect Generation)
- Development (see Development Iteration)

## Design document format

The game design document (GDD) is stored as a Markdown file, so it stays readable and editable outside Brikstep.

- **Headings match the UI:** the document uses fixed headings, one for each field of the Game Design UI, in the same order. UI elements, levels, entities, events and quests are headings under their own sections.
- **The UI is an editor for the file:** the Game Design UI is a structured editor for this Markdown file. Changes made in the UI are written to the file, and the UI reads the file when it opens.
- **Pipeline results live in the document:** the prompts generated by the pipelines, the choices the user made, and the locations of the generated assets (concept art, T-poses, 3D models) are stored in the GDD under the entity they belong to.
- **Recognisable file name:** a design document is a Markdown file whose name ends in `.gdd.md`, for example `my-game.gdd.md`. VS Code opens these files in the Game Design UI; any other Markdown file opens as plain text.
- **Assets next to the document:** generated files are stored in an `assets` folder beside the document, one subfolder per entity. The document refers to them with relative paths, so the project folder can be moved or shared as a whole.
- **Manual edits stay possible:** the user can edit the file as plain text. Text under a heading belongs to that field. Lines in a field that start with `#` are written as `\#`, so they are not mistaken for headings. Sections with headings Brikstep does not know are kept unchanged at the end of the document.

### Heading structure

The document always uses the headings below, in this order. Lists are Markdown bullet lists, and properties are bullets in the form `- **Name:** value`.

```markdown
# <game name>

## Pitch and core loop
### Pitch
### Core loop
## Design pillars              (list)
## Genre, audience and tone
### Genre
### Audience
### Tone
## Perspective and camera
## Controls and input
## Engine
## Multiplayer model
## UI
### <UI element name>          (properties: ID, Parent, Kind)
#### Description               (only when filled in)
#### Visual hints              (list; only when filled in)
#### Properties                (list of "name: value"; only when filled in)
#### Files                     (linked files; only when there are some)
## Levels
### <level name>               (properties: ID, Parent, Kind, Music)
#### Description               (only when filled in)
#### Properties                (list of "name: value"; only when filled in)
#### Files                     (linked files; only when there are some)
## Entities
### <entity name>              (properties: ID, Parent, Type; older files say Visual type)
#### Description
#### Visual hints              (list)
#### Animations                (list)
#### Sound effects             (list)
#### Mechanics                 (list of "name: value")
#### Files                     (linked files; only when there are some)
#### Concept art               (only once the concept art pipeline has run)
##### Prompts                  (property: Prompt, only for a typed or edited prompt; then a checklist, [x] marks the chosen prompt)
##### Concept images           (checklist of images; [x] marks the chosen image)
##### Crop                     (property: Area, as "x, y, width, height" in pixels)
##### T-poses                  (checklist of images; [x] marks the chosen T-pose)
#### 3D models                 (checklist of links; [x] marks the chosen model; only once there are some)
#### Generated sounds          (only once the Sound Effects workflow has been used)
##### <sound effect name>      (properties: Prompt, Seconds; then a checklist of links, [x] marks the chosen sound)
## Events
### <event name>               (properties: ID, Parent, Trigger)
## Questchains
### <questchain name>          (property: ID)
### <quest name>               (properties: ID, Parent, Available on, Presented by, Ends on)
#### Start text                (only when filled in)
#### Progression text          (only when filled in)
#### Objectives                (list; only when filled in)
#### Completion text           (only when filled in)
#### Event effects             (list of "event ID: what happens"; only when filled in)
#### Rewards                   (list of "name: value"; only when filled in)
## Global systems              (list)
## Progression and economy
## Win, lose and save rules
## Story and world setting
## Scope and milestones
```

- **Trees:** the UI, levels, entities, events and questchains are all trees, stored the same way: they are listed one after another under their section, and the tree is stored with the `Parent` property, which holds the parent's ID, so a tree can be as deep as needed. An item without a `Parent` is at the top level. The order in the file is the order in the tree. IDs are made from the name, at most about 40 characters (a name as long as a sentence gives its first few words), and can be changed in the item's detail card. Older files with areas written as nested headings (`#### area` under `### level`) are still read, and are written in this form on the next change. Older files with the UI as two lists (`### Menus` and `### HUD`) are read as a Menus and a HUD element with one element inside per item.
- **Questchains:** a questchain and its quests are listed one after another. An item without a `Parent` is a questchain, which has only a name and an ID; an item whose `Parent` is a questchain is a quest of it. A quest is always directly inside a questchain. `Available on`, `Ends on` and the event effects name events by their ID, for example `- wolf-king-dies: play the victory music`. An event that sets off several things gets one bullet for each.
- **Files:** each linked file is one bullet, a Markdown link with the file's name and location followed by its type in brackets, for example `- [Front view](assets/slime/front.png) (Concept)`. The location is relative to the design document's folder, with forward slashes; only a file on another drive gets its full path. A location with spaces or brackets is wrapped in `<...>`. The type is left out when it is empty.
- **Images:** generated images are written as Markdown images, for example `- [x] ![Concept 2](assets/knight/concept-2.png)`, so they also show in VS Code's Markdown preview. 3D models are written as links, for example `- [x] [Model 1](assets/knight/model-1.glb)`.

## Game design section

The Game Design UI provides the core definition of the game. It opens in the center of VS Code and edits the design document (see Design document format).

- **Import Button:** Allows importing an existing GDD. (GDD Import)
- **Preset:** Selecting a preset sets the other fields to values intended to deliver a specific result. Every value stays editable. (see Presets)
- **Name:** the working title of the game.
- **Pitch and core loop:** a one or two sentence description of the game, and the moment-to-moment loop the player repeats. The rest of the section should support this.
- **Design pillars:** three to five principles that settle design disputes, such as "exploration over combat" or "readable difficulty".
- **Genre, audience and tone:** the genre, target audience and tone. These shape many later decisions and feed the Steam page.
- **Perspective and camera:** top-down, side-on, first-person, isometric and so on. This drives animation, level layout and model needs.
- **Controls and input:** the input devices supported and the main action mapping.
- **Engine:** the game engine the project targets.
- **Multiplayer model:** one of the following:
  - Singleplayer
  - Singleplayer, prepared for possible multiplayer later
  - Session-based multiplayer
  - MMO with a server
  - Other
- **UI:** A tree structure of every part of the game's user interface: menus, screens, HUD parts, buttons, panels, icons. Each part is a separate item, so it can be designed and generated on its own, and parts go inside what holds them (the buttons inside their menu, the health bar inside the HUD). Each UI element can include:
  - **Kind:** what it is, in the maker's own words (for example Menu, HUD element or Button).
  - **Description:** what it is for and what it shows.
  - **Visual hints:** how it looks.
  - **Properties:** facts about it as "name: value", such as "Position: top left". An element inherits the properties of the elements it is in.
- **Levels:** A tree structure of the game's places, as deep as the game needs: levels can be grouped, and places can hold other places, for example world, continent, country, province, city, neighbourhood, street, house, floor, room. A game with a single open world can have one level. Each level can include:
  - **Kind:** what the place is, in the maker's own words (for example City or Room).
  - **Music:** the music that plays there. A place without music plays the music of the nearest place around it that has some.
  - **Description**
  - **Properties:** facts about the place as `name: value`, such as `Climate: cold`. Places inherit the properties of the places they are in, as entities inherit mechanics, and can override them.
- **Entities:** A tree structure of every entity in the game, including the player, NPCs, enemies and bosses. Each entity can include:
  - Name
  - Description
  - Visual hints
  - Type: None, 3D, Composite 3D, Cloth, 2D sprite using image to video, 2D sprite using Base Character + Posing, Vector based, skeletal sprite. None is for grouping entries (such as "Enemies") that place entities in a hierarchy without being something to generate: they are left out of the concept art and texturing tabs, and the implementation plan builds them as a shared base instead of something placed in the game.
    - 3D: one mesh. When a 3D entity has 3D entities inside it (3D, Composite 3D or Cloth), those are its parts, generated separately, and its final mesh is the parts merged into one.
    - Composite 3D: several meshes, its parts, that stay separate and are attached to each other in the engine (Godot: meshes sharing one Skeleton3D; Unity: SkinnedMeshRenderers sharing one bones array; Unreal: Leader Pose Component; Three.js: SkinnedMeshes bound to one Skeleton).
    - Cloth: a single-layer mesh for cloth physics (Godot: SoftBody3D; Unity: the Cloth component; Unreal: Chaos Cloth).
    - The order of the parts decides how the skeletons are attached: the first part carries the base skeleton, and each next part attaches to the skeleton built so far. A part is a piece of its parent, not a kind of it, so a base entry whose children are kinds of it (such as "Monsters") is None, not 3D.
    - Each part goes through the concept art workflow on its own; its prompt says it is a part, and a Cloth prompt asks for one thin layer of fabric. The implementation plan says how to merge or attach the parts, and how to simulate cloth, for the chosen engine.
  - Animations
  - Sound effects
  - Mechanics, such as HP, mana, or faction reputation
  - Entity hierarchy:
    - Entities are organized as a tree, so child entities inherit from their parents.
    - The tree is edited like the level tree (see below).
- **Events:** Things that happen in the game and that quests react to. Events can be put inside another one to group them. Each event has:
  - **Name**
  - **Trigger:** what makes it happen, in the maker's own words. The drop-down suggests: entity dies, item obtained, quest completed, player logs in, talking to an entity, area discovered.
- **Questchains:** Each questchain has a name and holds its quests, in the order the player gets them. Each quest can include:
  - **Available on:** the event that makes the quest available.
  - **Presented by:** how the player is offered the quest: added to an entity's dialog, popped up, added to the quest log immediately, or anything else.
  - **Start text**, **Progression text** (shown while the quest is not finished yet) and **Completion text**
  - **Objectives**
  - **Event effects:** the events that set off animations, sounds, music, voice lines, cutscenes and so on during the quest.
  - **Ends on:** the event that ends the quest. The same event can make the next quest available, so the chain progresses by itself.
  - **Rewards:** XP, items, currency and so on, as "name: value".
  - The card shows the name and trigger of each event the quest names, or says that the event does not exist yet. Quests follow when an event's ID changes. Removing a questchain also removes its quests.
- **Folding sections:** many fields are filled in once and then left alone, so every section of the Game Design tab can be folded away by clicking its heading. A folded section shows a one-line preview of its content next to the heading. *Fold all* and *Unfold all* fold or unfold every section at once. Which sections are folded is remembered per project (in VS Code's workspace storage, not in the design document).
- **Tree editing:** the UI, level, entity, event and questchain trees work the same way; only the detail card next to the tree, which edits the selected item, differs. A newly added item is selected, with the cursor in its Name field and the name selected, so typing names it straight away. The detail card stays in view while a long tree scrolls past it. Each card has an ID field:
  - The ID can be changed to something readable. It is checked while typing: lower-case letters and digits joined by hyphens or underscores, at most 60 characters, and unique in its tree. Press Enter (or leave the field) to change it, or Escape to undo the typing. The items inside follow: their Parent becomes the new ID.
  - A new item gets a placeholder ID such as `new-part-18` or `level-4`. When the item is given a real name, the placeholder becomes an ID made from that name. An entity that already has concept art keeps its ID.
  - An entity's folder of generated files (`assets/<entity id>/`) is renamed with its ID, so folder names stay as readable as the IDs. While a new ID is typed, the ID field warns that the folder will be renamed. The folder is moved with `git mv` when Git tracks its files (Git then records a rename, and the files' history follows); otherwise it is renamed. The paths in the entity's concept art follow, and the design document is saved at once, so the file and the folders always agree. Ctrl+Z does not move the folder back; changing the ID back does. When a folder with the new name already exists, nothing changes and Brikstep says why.
  - A placeholder ID of an entity that already has a folder of generated files does not follow its name; it only changes when the ID is changed on purpose.
  - **Drag and drop:** dropping an item on the top or bottom part of another item places it before or after that item; dropping it in the middle puts it inside. Everything inside a moved item moves with it. A zone below the tree moves an item to the end of the top level.
  - **Buttons:** the detail card moves the selected item up or down among the items next to it, out of the item it is in, or into the item above it, and adds a new item inside it.
  - **Folding:** items with items inside them can be folded away, for deep trees.
  - **Inheritance:** the detail card shows what the item inherits from the items it is in (mechanics for entities, music and properties for levels).
  - **Files:** the detail card of a UI element, level or entity has a Files list, linking the item to files made for it, such as concept images, models or music made before the project used Brikstep. Each row has:
    - **Name:** a short name for the file. When a file is chosen for a row without a name, the row gets the file's name.
    - **Type:** what the file is. The drop-down suggests the types the generation workflows use, and any other word works too:
      - every item: Prompt, Concept, Cropped Concept;
      - 3D, Composite 3D and Cloth entities: T-Pose, Very High-Poly Model, High-Poly Model, Low-Poly Model, Texture, Normal Map, and for Cloth also Cloth Mesh (made by the 3D to cloth tab);
      - 2D entities (the 2D sprite, vector and skeletal sprite types): Base Sprite, End Sprite, Sprite Sheet;
      - entities without a type, and grouping entities (None): both the 3D and the 2D types;
      - levels: Level File, Material, Music;
      - UI elements: Game-Ready Art.
    - **Location:** where the file is, relative to the design document's folder. The … button chooses the file in a file dialog; the location can also be typed. A location whose file does not exist is shown in red.
    - **Open** opens the file in VS Code, and ✕ removes the row (the file itself stays).
    - *+ Add file* opens the file dialog and adds a row for the chosen file.
    - Linked files in an entity's `assets/<entity id>/` folder follow when the entity's ID changes and the folder is renamed.
- **Global systems:** the game-wide rules that entities plug into, such as the faction system, combat model, crafting, and damage and stat formulas. These give entity stats a shared meaning.
- **Progression and economy:** XP, unlocks, currencies, and how items and rewards flow through the game.
- **Win, lose and save rules:** the end conditions, failure states, and whether saves are manual, automatic or checkpoint-based.
- **Story and world setting:** the premise, setting and narrative structure, such as linear, branching or emergent.
- **Scope and milestones:** the target length, the number of levels, and the milestones for a vertical slice and release.

### GDD Import

Import turns existing design notes into the Brikstep format with an AI model. The model is chosen like the other AI operations ("Import design document").

- **Several files:** the user can select one or more files at once, for example notes spread over separate documents.
- **Merging, not replacing:** each file is converted on its own, and Brikstep itself (not the AI) then makes a **merge proposal**: a JSON file next to the design document, named `<game>.import-<date>-<time>.merge.json`. The design document does not change until the user applies the proposal.
- **Merge proposal editor:** the proposal opens in its own editor in the center. It shows, per part of the design that the notes talk about (each field, level, entity, event, quest and extra section), the current text, what each imported file says (grouped by file), and the proposed result:
  - **Keep Current** next to the current text, **Use Imported** and **Add Imported** next to each imported text, change the proposed box. Add adds text as a new paragraph, adds missing list items, and fills in a level or entity field by field.
  - The proposed box can also be typed in. Every click and every edit is saved to the JSON file straight away.
  - The proposal starts with plain merge rules applied: empty fields are filled in, missing list items are added, entities are matched by name and levels, events and quests by name inside the same parent. Where an imported text differs from the user's, the proposal keeps the user's text until the user chooses otherwise.
  - **Apply** at the bottom writes the parts whose proposed value differs from the current one into the design document, saves it, and records in the JSON file when it was applied. Other parts are left as the design document has them by then. An applied proposal can still be read, but no longer changed. Ctrl+Z in the design document undoes the apply.
- **Long files:** a file too long for the model's context is split into parts, preferably at its headings, and each part is imported separately.
- **Imperfect answers:** lines of the model's answer that do not fit the format are not thrown away but kept in an "Import notes" section at the end of the document, to be moved by hand. Text the model copied from the format template is removed.
- **Progress and cancelling:** the progress notification shows the file and part being converted, how much text the model has written, which section it is writing and the time spent. Cancel stops the conversion; parts already converted can still be merged.
- **Fast failure:** before converting anything, Brikstep checks within ten seconds that Ollama is running and has the chosen model installed.

### Presets

To overcome blank-canvas anxiety, the user can start from a preset. A preset pre-fills the fields above with typical choices for a genre, and every value stays editable. Presets are starting points, not templates the user must follow.

- **Blank:** no pre-filled values.
- **Platformer:** side-on perspective, single player, level-based with music per level, and common mechanics such as HP and lives.
- **Action RPG:** third-person or isometric perspective, single player, with global systems for stats, loot and progression.
- **Roguelike:** procedurally generated levels, single player, with permadeath as a win/lose rule.
- **Survival crafting:** open world with a single level, with crafting and needs (hunger, warmth) as global systems.
- **Puzzle:** single player, a level-based structure, and minimal entities.
- **Infinite runner:** side-on or behind-the-character perspective, single player, with an endless procedurally generated track, lane-based controls, and a score and progression system. Typical entities are the runner, obstacles, collectibles and power-ups, with swipe or tap controls.
- **Narrative adventure:** story-led, with branching structure and a focus on entities as characters.
- **Top-down shooter:** top-down perspective, with session-based multiplayer as an optional choice.
- **Strategy:** top-down or isometric perspective, with unit entities and a progression and economy system.
- **Idle or clicker:** single player, with a progression and economy system as the core loop.
- **Multiplayer arena:** session-based multiplayer, with entities for characters and a win condition per match.
- **MMO:** MMO with a server, with a persistent world, global systems and a progression and economy system.

## Description-to-concept-art pipeline

Brikstep takes a written description of a character, entity, level or level area through to a clean T-pose reference image, which the 3D and 2D pipelines then build on. Each step produces options, and the user chooses which to continue with, iterating until satisfied. The intended path is to process entities in batches and let the app switch LLM models.

- **Opens in the center:** the pipeline opens in its own editor tab in the center of VS Code, separate from the Game Design UI.
- **Entity selection:** the user selects which entities from the design document to process.
- **Bulk generation:** each generation step runs for all selected entities at once, so one model is loaded per step instead of switching models for every entity.
- **Results stored in the GDD:** generated prompts, the user's choices and the locations of the generated assets are written to the design document under each entity (see Design document format).

- **Fit depends on expected load:** whether a model fits depends on the GPU load the user expects during processing. Brikstep shows the current GPU load and which models will fit within it.
- **Mixed VRAM and system RAM:** the user can choose to run a model that spills from VRAM into system RAM. This is slower, but may give better results.
- **Overnight batches:** when a model runs out of VRAM, Brikstep recommends running large batches of generations overnight.

1. **Description to prompt:** the user's description is converted into a generation prompt (suggested LLM Qwen3.5 12B).
2. **Prompt to concept art:** multiple concept art images are generated from the prompt (suggested FLUX.1 schnell in fp8).
3. **Concept art selection:** the user picks a concept to continue with. They can iterate (regenerate or refine) until satisfied. When chosing they must crop the concept art to the figure to be used as base for the next step.
4. **Concept art to T-pose:** for the chosen concept, the background is removed and the figure is turned into a T-pose reference (suggested Qwen-Image-Edit (2509 release, fp8)).

- **Prompt box:** under the prompt options of each entity is a box with the prompt the next steps use. Choosing an option copies its text into the box, where it can be edited; the option itself stays as it was. A prompt can also be typed straight into the box, without generating one first. The text is saved when the user leaves the box. Choosing another option replaces the text; a text that was typed or edited is then kept as an option. Emptying the box leaves the entity without a prompt. Prompts generated later are added as options and do not replace the text in the box.
- **Looking and choosing:** clicking a picture shows it large, with buttons to go to the previous or next option. *Choose* continues with a picture, and *Unselect* undoes that, so nothing is chosen in that step (a chosen prompt can be unselected too). Unselecting a concept image also removes its crop; unselecting a linked file takes it out of the results, while it stays an option.
- **Description:** an entity's description can be edited in its row in the Concept art tab, so a missing one can be written without looking the entity up in the Game Design tab.
- **Linked files:** files linked in an entity's Files list (see Tree editing) are offered as options of the steps they fit, after the generated ones and marked "linked", so work made before Brikstep is used instead of generated again:
  - a **Prompt** file (a short text file) is a prompt option, showing the text in the file;
  - a **Concept** or **Cropped Concept** is a concept image option;
  - a **T-Pose** is a T-pose option.
  - Choosing a linked option adds it to the entity's results in the design document (with its location as linked), so the next steps use it like a generated one. A Cropped Concept already shows only the figure, so choosing it sets the crop to the whole image. The crop dialog also has a *Whole image* button.

## Concept-art-to-3D-model pipeline

The 3D Entities workflow, with a similar UI to the concept art pipeline: a table of the entities with a 3D type (3D, Composite 3D and Cloth), in which the user ticks entities and makes models for all of them at once.

1. **T-pose to 3D model:** multiple 3D models are generated from the T-pose (suggested Trellis.2).
   - **Picture:** the entity's chosen T-pose, or else the first T-Pose in its Files list. With *Without a T-pose, use the concept image* ticked, an entity without either uses its chosen concept image, cut to its crop: for objects such as a sword, which have no pose.
   - **Options:** the number of models per entity (each with its own seed), and about how many faces (triangles) each model gets (50,000 by default).
   - **Built-in workflow:** ComfyUI's own Trellis.2 nodes cut out the figure, make a rough shape, a detailed surface and its colours, and then turn that very dense surface into a clean closed mesh with the wanted number of faces, UVs, and textures of 2048 by 2048 pixels (colour, metal and roughness, and a normal map holding the fine detail). It needs a recent ComfyUI and these files in its `models` folder: a Trellis.2 model in `diffusion_models` (chosen in the AI models tab), `trellis_2_shape_vae_bf16.safetensors` and `trellis_2_texture_vae_bf16.safetensors` in `vae`, `dino_v3_L_naf_fp32.safetensors` in `clip_vision` and `birefnet.safetensors` in `background_removal`.
   - **Results:** each model is saved as `assets/<entity id>/model-<time>-<seed>.glb`, with a preview picture of its four sides next to it (same name, `.png`), and added to the entity's 3D models in the design document as soon as it is ready. Cancelling keeps the finished ones.
2. **Model selection:** the user picks a generated 3D model to continue with, iterating until satisfied, similar to the concept art. The first model is chosen by itself. The Low-, High- and Very High-Poly Models in the entity's Files list are offered as well, marked "linked". Each model can be opened in the computer's 3D viewer or shown in its folder. The Texturing and 3D to cloth tabs start from the chosen model.

- **Tree:** the table shows the entities as a tree, to look at but not to edit (that is done in the Game Design tab). Entities without a 3D type that have 3D entities inside them, at any depth, such as "Enemies", are shown as groups. Ticking a group ticks all 3D entities below it, also those the search hides; the user can then untick some of them again (the group's box then shows a dash). A 3D entity's own box is only for its own model; a button ticks what is inside it.
- **Search:** a search box shows only the entities and groups whose name, ID, type or description contains every word typed. *Show children of found entities* also shows everything inside them, however deep. An entity whose parent is not shown says what it is in. The select-all box works on the rows shown. Ticks stay when the search changes, so entities from several searches can be made in one run; the tab says how many ticked entities the search hides and can untick them.
- **Parts:** an entity made of parts (3D entities inside it, see the Entities list) names them in the table. Its parts each get their own model; the entity itself only needs to be ticked when it needs a model of its own too, such as the body.

## Texturing

The Texturing workflow gives a 3D model new textures painted from a reference picture. It works on any model: one made by the 3D pipeline, an earlier texturing result (to texture it again), or any model file in the project.

1. **What to texture:** the user picks an entity of the design document (or none), the 3D model (`.glb`, `.gltf`, `.obj`, `.fbx`, `.stl` or `.ply`) and the reference picture. By default Brikstep offers the entity's chosen T-pose or concept image as the picture, and the model chosen in the 3D Entities tab, then the models in its assets folder. Files linked in the entity's Files list are offered too: its Cloth Mesh, Low-Poly, High-Poly and Very High-Poly Models, after the chosen model and before the others (the first model in the list is picked by default), and its T-Pose, Cropped Concept and Concept files as pictures (used by default when the entity has no chosen T-pose or concept image).
2. **Options:** each option is one run of the workflow with a new seed. Brikstep uploads the model and the picture to ComfyUI and saves every result as `assets/<entity id>/textured-<time>-<seed>.glb` (`assets/textured/` without an entity).
3. **Results:** the textured models are listed in the tab, where each can be opened in the computer's 3D viewer, shown in its folder, or textured again.

Texturing always uses a custom ComfyUI workflow (see below): Brikstep has none built in, since good texturing workflows (such as ComfyUI's UltraTex template) depend on models the user downloads. The workflow needs a Load 3D node titled "Brikstep mesh", a Load Image node titled "Brikstep image", and a Save GLB node at its end.

## 3D to cloth

The 3D to cloth workflow turns a generated 3D model of a piece of cloth into a single-layer mesh for cloth physics (an entity of type Cloth). Image-to-3D models such as Trellis make closed models with an outside and an inside surface, which cloth simulation cannot use; this workflow keeps one side and gives it even faces. It uses Blender (free, blender.org), run without its window, through a script that comes with Brikstep (`media/blender/cloth.py`). Brikstep uses the newest Blender in the usual places, or the program set in the `brikstep.blenderPath` setting (the tab has a button to choose it).

1. **What to convert:** the user picks an entity (Cloth entities come first in the list, then the other 3D types) and the model to convert: the model chosen in the 3D Entities tab first, then the Low-, High- and Very High-Poly Models in its Files list, then the models in its assets folder, or any model file.
2. **Body:** optionally, a model of the body the cloth hangs on: by default the first model of the entity the cloth is a part of (see the Entities list), or else of its parent. The body is only used to tell the outside from the inside and to find where to pin; it is not in the result.
3. **Options:**
   - **Keep:** which side stays: *Outside* (pointing away from the body, or from the model's vertical centre line without one: skirts, dresses, coats), *Back* (capes and cloaks) or *Front* (flags, banners, aprons).
   - **Pin:** which vertices stay attached: *where it touches the body* (the vertices closest to the body, such as a cape's shoulders or a skirt's waistband; the default when there is a body), the *top edge* (the default without a body, and the right choice when the cloth does not touch the body model), or none.
   - **Faces:** about how many faces the result gets (2000 by default).
4. **The steps in Blender:** a voxel remesh makes the model one clean closed surface; the faces of the side that is not kept are deleted, with the rim and small loose bits; QuadriFlow gives the remaining sheet evenly sized quads (Blender's decimate is used when QuadriFlow refuses a mesh); the pinned vertices are marked; the UVs are unwrapped so the Texturing tab can paint it; the material is two-sided.
5. **Results:** each result is saved as `assets/<entity id>/cloth-<time>.glb` (`assets/cloth/` without an entity), with the pinned vertices white in its vertex colours (black is free), and a `.blend` next to it with a "pin" vertex group. The results are listed in the tab, where each can be opened in the computer's 3D viewer, shown in its folder, or linked to the entity: it is then added to the entity's Files list as its Cloth Mesh, which the Texturing tab offers first and the implementation plan uses.

It works best on capes, skirts, dresses, banners and loose clothing. Sleeves, trouser legs and deep folds can lose faces, since their inside faces the body from every side.

## Custom ComfyUI workflows

Every ComfyUI step (concept art, T-pose, 3D model, texturing, sound effect) can use a workflow the user made in ComfyUI instead of the one that comes with Brikstep, so someone comfortable with ComfyUI can change how a step works: other models, several models chained together, extra clean-up nodes, even a language model inside the chain.

1. **Start:** in the AI models tab, *Save it as a starting point…* saves a step's built-in workflow (with Brikstep's markers in place) as a file to drag into ComfyUI. A ComfyUI template works as well.
2. **Mark the inputs:** Brikstep fills in the step's inputs before each run. In a text box, `{{prompt}}` is replaced by the entity's prompt. A node renamed (right-click, Title) to one of these is filled by Brikstep:
   - "Brikstep prompt": a text node gets the prompt,
   - "Brikstep image": a Load Image node gets the input picture,
   - "Brikstep mesh": a Load 3D node gets the 3D model,
   - "Brikstep crop": an Image Crop node gets the rectangle drawn around the figure (T-pose only; without it the whole concept image is used),
   - "Brikstep seconds": a node with a length, such as Empty Latent Audio, gets the number of seconds (sound effects only).
   Every `seed` and `noise_seed` gets a new random number, so each run gives a new option.
3. **Export:** the workflow is saved with ComfyUI's *Workflow > Export (API)* (the normal Save writes a different format, which Brikstep recognises and explains). The file is best kept in the project, for example in a `comfyui/` folder, so it is tracked by Git.
4. **Choose it:** *Use a custom workflow…* in the AI models tab picks the file for a step; it is stored as a path relative to the project in `brikstep.imageOperations`. Brikstep checks the file when it is chosen and before every run, and shows what is missing (for example a node that still needs its title). *Use the built-in workflow* goes back.

Brikstep collects what the workflow's save nodes write: the saved image (Save Image) for concept art and T-poses, the saved 3D model (Save GLB) for 3D models and texturing, the saved sound (Save Audio) for sound effects. A workflow for the 3D model step can also save a picture (Save Image), which becomes the model's preview; it sets its own number of faces and always gets the whole picture, without a crop. When ComfyUI rejects a workflow, for example because a model file it names is not installed, the reason is shown as ComfyUI gives it.

## Rigging

Rigging is done by [Rigstep](https://github.com/VincentVancalbergh/Rigstep), a separate app made by the same author: a rigging tool for gamers, built with Godot, with game-editor controls. It works on its own as well, so people who do not use Brikstep can rig their models with it too. Rigstep's README describes the tool in full.

In Brikstep, the Rigging workflow:

1. Lists the entities whose 3D model is finished, so the user can choose which to rig.
2. Starts Rigstep with the chosen entity's model and the target engine from the design document, so Rigstep opens with the matching skeleton template (Godot, Unity, Unreal Engine or Mixamo naming).
3. In Rigstep, the user fits the skeleton, accepts or refines the proposed skin weights, and tests the rig by posing it.
4. When the user exports, Brikstep stores the path of the rigged model under the entity in the design document.

Rigstep can be found through a setting (its install path); the Rigging workflow explains how to install it if it is missing.

## Concept-art-to-2D pipeline

Brikstep turns the chosen concept art of an entity into animated 2D sprites, using the entity's type to pick the method. The UI is similar to the concept art pipeline: the user selects entities, each step runs for all of them in bulk, and the results are stored in the GDD.

- **Orchestration:** an orchestrating model builds the ComfyUI workflows as JSON and sends them to the ComfyUI server. Which model orchestrates is configured per operation like every other AI operation; Claude Opus is a suggestion.
- **Base character and posing** (for pixel art and other frame-exact styles):
  1. **Base character:** a consistent base image of the character is generated from the concept art, with a fixed seed (suggested FLUX or SDXL with a pixel-art LoRA such as Pixel Art XL).
  2. **Pose frames:** for each animation in the entity's animation list, a sequence of pose skeletons (ControlNet OpenPose) is fed in frame by frame, so the proportions stay identical across every frame of a walk or attack cycle.
- **Image to video** (for smoother, non-pixel-art styles):
  1. **Motion:** the base character image is animated with a local video model in ComfyUI (suggested Wan or LTX), prompted with the motion of each animation.
  2. **Frames:** the frames are extracted from the video (for example with ffmpeg).
- **Cleanup and packing** (both methods):
  - Backgrounds are removed (for example with rembg).
  - For pixel art, pixels are snapped to a strict grid and limited to a fixed colour palette.
  - The frames are packed into a uniform sprite sheet with a matching JSON atlas, and the sheet's location is stored under the entity in the GDD.
- **Other types:** vector-based and skeletal sprites are planned; their steps are not defined yet.

## Concept-art-to-level(-area) pipeline

Brikstep turns a level or area description, its concept art and the entities placed in it into a playable level layout for the target engine. The UI is similar to the concept art pipeline, and levels or areas can be processed in bulk.

- **Director and builder:** to stop a model from producing overlapping geometry or broken coordinates, the work is split in two. Both roles are configurable operations, like every other AI operation.
  - **Director:** a strong model (suggested Claude Opus) produces the blueprint: a room graph, gameplay pacing, sightlines, and a strict JSON schema with bounding boxes, asset IDs and connection points.
  - **Builder:** a local model fills in one room or chunk at a time: dense prop lists, terrain heightmap scripts, or engine-specific scene files.
- **Constrained output:** where the runtime supports it (for example llama.cpp, vLLM or Outlines), the builder runs with JSON schema or grammar (GBNF) enforcement, so it cannot output malformed coordinates or syntax errors.
- **Suggested builder models for 3D** (suggestions to verify before use; availability and sizes change quickly):
  - Large workstations (48–64 GB of VRAM or more): Qwen3-Coder-Next, reported as an 80B mixture-of-experts model with about 3B active parameters, which makes large scene graphs fast to generate.
  - A single 24 GB GPU: Qwen3.8 27B (about 15–17 GB at 4-bit) for engine scripts in C#, GDScript, C++ or Python, or Devstral Small 2 (24B, about 13 GB at 4-bit) for strict JSON and many small tool calls.
  - 8–16 GB of VRAM: Qwen3.5-4B-3D-Coder, reported as a fine-tune for 3D scene generation and Three.js/GLB assembly.
- **2D levels:** the same approach applies, with one extra rule: keep the builder's context small. Local models lose spatial accuracy and speed as their context fills up, so the builder only receives the current room's spec, the tile legend, and the edge coordinates of the neighbouring rooms, so rooms join up seamlessly.

## Music Generation

The music defined for levels and areas can be generated with an audio generation model (suggested ACE-Step or HeartMuLa; to verify before use). Like the other pipelines, generation can be batched, and the generated files are stored in the GDD under the level or area.

## Sound Effect Generation

The Sound Effects workflow makes the sounds named in the entities' Sound effects lists. Its tab shows the entity tree with, under each entity, a row per sound effect. The user ticks sound effects (an entity's box ticks all of its own, a group's box all those inside it) and runs each step for all of them at once.

1. **Name to prompt:** a text model describes how each sound effect sounds and how long it lasts, from its name, the entity's description, what the entity is part of, and the game's genre and tone (the *Describe sound effect* operation in the AI models tab). Only empty prompts are written; every prompt and length can be typed or changed in the row.
2. **Prompt to sound:** several sounds are made from each prompt with Stable Audio 3 Small SFX in ComfyUI, in a few seconds each.
   - **Model files:** `stable_audio_3_small_sfx.safetensors` in ComfyUI's `models/checkpoints` and `t5gemma_b_b_ul2.safetensors` in `models/text_encoders`, both from [Comfy-Org/stable-audio-3](https://huggingface.co/Comfy-Org/stable-audio-3) (3.5 GB together).
   - **Licence:** the model has the [Stability AI Community License](https://stability.ai/community-license-agreement): the user owns the sounds and may sell a game with them while earning less than 1 million US dollars a year, and has to register with Stability for commercial use. The text encoder falls under Google's Gemma terms. Read both before selling a game.
   - **Length:** about the number of seconds asked for (1 to 60); a short sound such as a hit can end sooner.
   - **Results:** each sound is saved as `assets/<entity id>/sound-<name>-<time>-<seed>.wav` and added to the design document as soon as it is ready. ComfyUI saves FLAC, which not every game engine reads, so Brikstep turns it into WAV (16 bits). Silence at the start and end is cut off, so the sound starts at once in the game; this can be turned off. Other file types from a custom workflow are kept as they are.
3. **Selection:** each sound can be played in the tab. The first one is chosen by itself; the user can choose another or none. The implementation plan uses the chosen sounds.

- **Adding sound effects:** a sound effect can be added to an entity in the tab. *Show entities without sound effects* shows the other entities too.
- **Search:** as in the 3D Entities tab; it also looks in the names of the sound effects.
- **Renamed or removed sound effects:** generated sounds belong to the name in the Sound effects list. When that name is changed or removed, its sounds stay in the document and the tab says that they are no longer in the list.

## Development Iteration

Development of any software is an iterative process. An LLM can take the GDD and build the game. Brikstep can use the following approaches: 

- Single Low complexity LLM: One LLM is fed tasks piecemeal, asked to write tests and run them.
- High complexity Orchestrator LLM + optional agents: One LLM is fed the GDD and offered access to assistant agents to reduce costs. The orchestrator is the model the user configures for this operation (suggested Claude Opus 5.5 or better).
  - Multiple Agents can be added (suggested Qwen2.5-Coder via ollama)

Brikstep will build the game in increments so it is playable and testable from the start.

### Implementation plan

The Development item in the side bar proposes an implementation plan from the design document: `<game>.plan.md`, next to `<game>.gdd.md`. It is written so that a less capable model (the "single low complexity LLM" above), or a person, can build the game one small task at a time.

- **Made by rules, not by an AI:** the plan is built from the design document by fixed rules, so it costs nothing and gives the same result every time.
- **Guidelines first:** the plan starts with "How to work on this plan": one task at a time, read before writing, test first and never weaken a test, keep changes small, keep the game running, values in data files, assets only through the asset loader, never edit the design document (write questions instead), mark the task done with a note and commit, and report a blocked task instead of struggling.
- **Project facts:** the engine with its language, test framework and commands (Godot, Unity, Unreal Engine and Three.js are known; another engine gets general advice), filled in further by the builder.
- **Milestones**, in this order:
  - Foundation: project, tests, data files and an asset loader that uses Brikstep's generated assets when they exist and code-made placeholders otherwise.
  - First playable: camera, controls and the core loop in a test room.
  - Global systems: one task per system.
  - Entities, levels and UI: one task per item of each tree, parents first; a parent holds what its children share.
  - Events and quests: an event system with one task per event, and a quest system that runs quests from data with one task per quest (each only when the design document has them).
  - Rules and progression: progression and economy, winning, losing and saving, story, and multiplayer preparation when the model is not Singleplayer (each only when the design document says something about it).
  - Finish: using the generated assets, a full playthrough (bugs found become new tasks), and a build.
- **Tasks:** each has an ID, a Status (`to do`, `done` or `blocked`), what it depends on, a goal, the parts of the design document to read, numbered steps with the values that matter (such as the mechanics an entity inherits) and "Done when" checks.
- **Proposing again:** after the design document changed, the plan can be proposed again. Tasks are matched by their ID (made from the ID of the entity, level or UI element, so a task whose item got a new ID starts again as to do), so each task's status and notes, the filled-in project facts, tasks added under "Added tasks", and the Questions and Notes sections are kept.
- **Task prompts:** *Copy the prompt for the next task* puts a ready prompt on the clipboard for the first task that is to do and whose dependencies are done: the guidelines, the project facts, the task, and the parts of the design document it needs (an entity with the entities it inherits from), so the model needs nothing else. Those parts include the item's linked files, and the prompt tells the model to use them instead of placeholders; the asset loader task also reads them. Any other task can be picked too.
- **Skills:** the brikstep-workflows skill (see Skills for AI assistants) tells an assistant how to work on the plan and keep its layout.
It will create procedurally generated placeholder assets to be used if actual assets are not available. As the asset pipelines are run, the game will prefer the outputs of these at runtime.

The current state of the game will be stored in the Design Document.

### Source Control

Brikstep will require using Git as version control.
Brikstep will highly recommend publishing the repository to a remote one (Github, DevOps, Gitlab, ...).

## Future ideas

Ideas that are not planned yet, kept so they are not forgotten.

- **Several models per task:** allow assigning multiple LLMs to one task, so batch processing can distribute the workload over them (for example two Ollama machines, or a local model and a hosted one, each handling part of the selected entities).

## Status

Brikstep is in an early phase. The project is being shaped around the sections above, and this README describes its intended purpose.

## License

Brikstep is licensed under the GNU Affero General Public License v3.0. See [LICENSE](LICENSE) for details.
