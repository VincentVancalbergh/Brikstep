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

## Status

Brikstep is in an early phase. The project is being shaped around the sections above, and this README describes its intended purpose.

## License

Brikstep is licensed under the GNU Affero General Public License v3.0. See [LICENSE](LICENSE) for details.
