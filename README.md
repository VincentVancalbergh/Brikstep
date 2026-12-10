# Brikstep

Brikstep is an app that helps someone making a game build a complete design document. It takes the scattered decisions behind a game and organizes them into one structured, reviewable plan, from the core mechanics to the final store page.

## Purpose

Game projects often start with an idea and a lot of unstructured notes. Brikstep is meant to guide the maker through turning that into a full design document by isolating each area a game needs and capturing it in a consistent form:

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

The goal is a document that a solo developer or a small team can use as the single source of truth for what the game is, what it contains and how it will be shipped.

## Local-first AI

All LLM processing in Brikstep runs on local models. No project data is sent to a hosted AI service.

- **Per-action model choice:** the user selects which local model handles each action (for example, drafting mechanics, generating level descriptions, or writing store copy), so different tasks can use different models.
- **VRAM-aware suggestions:** Brikstep detects the available GPU memory and offers several model recommendations that fit it, so the user can pick a suitable model without researching hardware requirements first.
- **Live load view:** Brikstep shows the current GPU load and which models will fit alongside it, so the user can judge whether a model fits the workload they expect during processing.

## Game design section

The Game Design section of the app captures the core definition of the game.

- **Name:** the working title of the game.
- **Engine:** the game engine the project targets.
- **Multiplayer model:** one of the following:
  - Singleplayer
  - Singleplayer, prepared for possible multiplayer later
  - Session-based multiplayer
  - MMO with a server
  - Other
- **Levels:** the list of levels. A game with a single open world can have one level.
  - **Music:** each level can have its own music.
  - **Areas:** each level contains its areas.
    - **Music:** each area can have its own music, which can override the level's music.
- **Entities:** descriptions of every entity in the game, including the player, NPCs, enemies and bosses. Each entity can include:
  - Visual hints
  - Animations
  - Sound effects
  - Mechanics, such as HP, mana, or faction reputation
- **Entity hierarchy:**
  - Entities are organized as a tree, so child entities inherit from their parents.
  - A drag-and-drop interface re-parents entities within the tree.

## Description-to-3D-model pipeline

Brikstep takes a written description of a character or entity through to a rigged 3D model. Each step produces options, and the user chooses which to continue with, iterating until satisfied.

1. **Description to prompt:** the user's description is converted into a generation prompt.
2. **Prompt to concept art:** multiple concept art images are generated from the prompt.
3. **Concept art selection:** the user picks a concept to continue with. They can iterate (regenerate or refine) until satisfied.
4. **Concept art to T-pose:** the chosen concept is turned into a T-pose reference.
5. **T-pose to 3D model:** multiple 3D models are generated from the T-pose.
   - **Recommended model:** Trellis.2 is suggested for this step.
   - **Fit depends on expected load:** whether a model fits depends on the GPU load the user expects during processing. Brikstep shows the current GPU load and which models will fit within it.
   - **Mixed VRAM and system RAM:** the user can choose to run a model that spills from VRAM into system RAM. This is slower, but may give better results.
   - **Overnight batches:** when a model runs out of VRAM, Brikstep recommends running large batches of generations overnight.
6. **Model selection:** the user picks a model to continue with, iterating until satisfied.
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
