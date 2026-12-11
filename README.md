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
- **Deployment**: the platforms the game ships on and how it gets there.
- **Steam page setup**: the material and settings needed to publish and present the game on Steam.
- **Website**: the game's website and what it needs to communicate.
- **Other production needs**: anything else a complete design document should cover.

The goal is a supporting the person with a great idea in every way to reaching a completed and published game.

## AI Models

Brikstep supports both local and hosted AI models. The user controls, for each operation, which model performs it and where that model is located.

### Local

Local models run on hardware the user controls.

- **Same machine or another machine:** local models can run on the same computer as Brikstep, or on another machine the user controls, such as an LM Studio server on the local network. Brikstep connects to that machine to run the model. Ollama is used to interact with the LLM.
- **Visual models run in ComfyUI:** image and 3D models, such as those in the Description-to-3D-model pipeline, are run using ComfyUI. Brikstep sends workflows to a ComfyUI server, on the same machine or another one, and collects the generated images and models.
- **Per-action model choice:** the user selects which local model handles each action (for example, drafting mechanics, generating level descriptions, or writing store copy), so different tasks can use different models.
- **VRAM-aware suggestions:** Brikstep detects the available GPU memory and offers several model recommendations that fit it, so the user can pick a suitable model without researching hardware requirements first.
- **Live load view:** Brikstep shows the current GPU load and which models will fit alongside it, so the user can judge whether a model fits the workload they expect during processing.

### Hosted

Hosted models are run by external providers. As with local models, the user chooses per operation whether to use one.

Brikstep interacts with hosted AI coding tools and models using their respective CLI:

- **Claude Code** (Anthropic)
- **Codex** (OpenAI)
- **Copilot** (Microsoft)
- **Gemini** (Google)
- **Ollama** Cloud

## Target platform

Brikstep primarily targets Windows. The app, its user interface and its tooling are built and tested for Windows first. But where possible, a multi-platform approach is taken.

## User interface

Brikstep has a graphical user interface for the maker. The user creates, opens, edits and saves a design document through the UI, without needing to edit files or use the command line. The UI covers every section of the design document, starts from a preset, lets the user pick the model for each AI operation, and exports the finished document as Markdown.

The UI is built as a menu in the Primary Side Bar and multiple focus areas in the center.

- **The side bar is only a menu:** the Brikstep side bar lists the parts of Brikstep the user can open. It does not contain their UI itself.
- **Each part opens in the center:** clicking an option opens that part as its own editor tab in the center of VS Code, so the user has plenty of screen space. Each part opens in a separate tab, so they can be used side by side.

In the Brikstep Side bar the user can open the:
- Game Design UI (see Game Design section)
- 3D Entity pipeline (see Description-to-3D-model pipeline)

## Design document format

The game design document (GDD) is stored as a Markdown file, so it stays readable and editable outside Brikstep.

- **Headings match the UI:** the document uses fixed headings, one for each field of the Game Design UI, in the same order. Levels, areas and entities are nested headings under their own sections.
- **The UI is an editor for the file:** the Game Design UI is a structured editor for this Markdown file. Changes made in the UI are written to the file, and the UI reads the file when it opens.
- **Pipeline results live in the document:** the prompts generated by the 3D Entity pipeline, the choices the user made, and the locations of the generated assets (concept art, T-poses, 3D models) are stored in the GDD under the entity they belong to.

## Game design section

The Game Design UI provides the core definition of the game. It opens in the center of VS Code and edits the design document (see Design document format).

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
- **Levels:** A tree structure holding the list of levels and their areas. A game with a single open world can have one level.
  - **Music:** each level can have its own music.
  - **Areas:** each level contains its areas. Areas can have their own subareas.
    - **Music:** each area can have its own music, which can override the level's music.
- **Entities:** A tree structure of every entity in the game, including the player, NPCs, enemies and bosses. Each entity can include:
  - Name
  - Description
  - Visual hints
  - Animations
  - Sound effects
  - Mechanics, such as HP, mana, or faction reputation
  - Entity hierarchy:
    - Entities are organized as a tree, so child entities inherit from their parents.
    - A drag-and-drop interface re-parents entities within the tree.
- **Global systems:** the game-wide rules that entities plug into, such as the faction system, combat model, crafting, and damage and stat formulas. These give entity stats a shared meaning.
- **Progression and economy:** XP, unlocks, currencies, and how items and rewards flow through the game.
- **Win, lose and save rules:** the end conditions, failure states, and whether saves are manual, automatic or checkpoint-based.
- **Story and world setting:** the premise, setting and narrative structure, such as linear, branching or emergent.
- **Scope and milestones:** the target length, the number of levels, and the milestones for a vertical slice and release.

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

## Description-to-3D-model pipeline

Brikstep takes a written description of a character or entity through to a rigged 3D model. Each step produces options, and the user chooses which to continue with, iterating until satisfied. The intended path is to process entities in batches and let the app switch LLM models.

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
5. **T-pose to 3D model:** multiple 3D models are generated from the T-pose (suggested Trellis.2).
6. **Model selection:** the user picks a generated 3D model to continue with, iterating until satisfied, similar to the concept art.
7. **Skeleton:**
   - Brikstep proposes a skeleton based on the target game engine.
   - The user can instead import a skeleton from popular formats.
   - A built-in skeleton editor allows manual changes.
8. **Skinning proposal:** Brikstep proposes where the skeleton sits relative to the model and the bone weights that drive each part of the mesh.
9. **Refinement:**
   - The user can reposition the skeleton relative to the model.
   - The user can move the skeleton without editing it, to check whether the model deforms correctly.
   - Weights can be adjusted at any time, independent of skeleton edits.

## Status

Brikstep is in an early phase. The project is being shaped around the sections above, and this README describes its intended purpose.

## License

Brikstep is licensed under the GNU Affero General Public License v3.0. See [LICENSE](LICENSE) for details.
