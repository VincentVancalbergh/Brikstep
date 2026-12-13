// This file contains preset game designs that serve as starting points for users.
// Each preset pre-fills the Game Design fields with typical choices for a genre, which users can then modify.
// Presets are listed in the README's Presets section. The name and pitch stay empty: they belong to the user's game.

import { DesignDocument, Entity, Level, VisualType, createEmptyDesign, slug, uiFromLists } from "./designDocument";
import { uniqueId } from "./tree";

/**
 * Presets write their levels nested (a level with its areas inside), which is easier to read here.
 * createPreset turns them into the design document's flat level list.
 */
interface NestedLevel {
  name: string;
  music?: string;
  areas: NestedLevel[];
}

/** A preset as written below: a design document with nested levels and the UI as two lists. */
type PresetSource = Omit<DesignDocument, "levels" | "ui"> & { levels: NestedLevel[]; ui: { menus: string[]; hud: string[] } };

/** Turns nested levels into the flat list of the design document, with IDs and parent links. */
function flattenLevels(nested: NestedLevel[]): Level[] {
  const levels: Level[] = [];
  const add = (node: NestedLevel, parentId: string | undefined) => {
    const level: Level = { id: uniqueId(levels, slug(node.name)), name: node.name };
    if (parentId) { level.parentId = parentId; }
    if (node.music) { level.music = node.music; }
    levels.push(level);
    node.areas.forEach(area => add(area, level.id));
  };
  nested.forEach(node => add(node, undefined));
  return levels;
}

/**
 * Builds an entity in one line, filling in empty lists for any details that are left out.
 * A parentId makes the entity a child: it inherits the parent's mechanics and only lists what differs.
 */
function entity(id: string, name: string, visualType: VisualType, description: string, details: { visualHints?: string[]; animations?: string[]; soundEffects?: string[]; mechanics?: { [key: string]: string | number }; parentId?: string } = {}): Entity {
  return {
    id,
    name,
    description,
    visualType,
    visualHints: details.visualHints ?? [],
    animations: details.animations ?? [],
    soundEffects: details.soundEffects ?? [],
    mechanics: details.mechanics ?? {},
    ...(details.parentId ? { parentId: details.parentId } : {})
  };
}

/** Shorthand for a level with areas that have no subareas. */
function level(name: string, music: string, areas: string[]): NestedLevel {
  return { name, music, areas: areas.map(area => ({ name: area, areas: [] })) };
}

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
  const preset = presetSource(name);
  return { ...preset, levels: flattenLevels(preset.levels), ui: uiFromLists(preset.ui.menus, preset.ui.hud) };
}

/** The presets, with nested levels. */
function presetSource(name: string): PresetSource {
  switch (name) {
    // Blank - No predefined settings, serves as a clean slate.
    case "Blank":
      return { ...createEmptyDesign(), levels: [], ui: { menus: [], hud: [] } };

    // Platformer - side-on, singleplayer, levels with music per level, HP and lives.
    case "Platformer":
      return {
        ...createEmptyDesign(),
        coreLoop: "Run and jump through a level, avoid hazards and enemies, collect coins and reach the goal flag.",
        designPillars: ["Tight, responsive jumping", "Levels that teach one idea at a time", "Secrets that reward exploration"],
        genre: "2D platformer",
        audience: "All ages; players who enjoy skill-based action",
        tone: "Bright, cheerful and playful",
        perspective: "Side-on 2D with a camera that follows the player",
        controls: "Gamepad or keyboard: move, jump (hold for a higher jump), run",
        multiplayerModel: "Singleplayer",
        ui: { menus: ["Main menu", "World map", "Pause menu", "Settings"], hud: ["Hearts", "Lives", "Coin counter", "Timer"] },
        levels: [
          level("Green Hills", "Upbeat chiptune with a bouncy bass line", ["Meadow", "Mushroom caves"]),
          level("Frozen Peaks", "Light, chiming melody with sleigh bells", ["Ice slopes", "Summit"]),
          level("Lava Castle", "Tense, fast organ theme", ["Outer walls", "Throne room"]),
        ],
        entities: [
          entity("hero", "Hero", "2D sprite (base character and posing)", "The player character: small, quick and brave.", {
            visualHints: ["Round, readable silhouette", "Bright red cap and scarf", "Big expressive eyes"],
            animations: ["idle", "run", "jump", "fall", "hurt"],
            soundEffects: ["jump", "land", "hurt"],
            mechanics: { HP: 3, lives: 3, speed: 6, jumpHeight: 4 }
          }),
          entity("enemy", "Enemy", "2D sprite (base character and posing)", "Base for all enemies; touching one hurts the hero, jumping on top defeats it.", {
            mechanics: { HP: 1, damage: 1 }
          }),
          entity("walker", "Walker", "2D sprite (base character and posing)", "Walks back and forth and turns around at edges.", {
            visualHints: ["Grumpy mushroom with tiny feet", "Brown and beige colours"],
            animations: ["walk", "squashed"],
            soundEffects: ["squash"],
            mechanics: { speed: 2 },
            parentId: "enemy"
          }),
          entity("flyer", "Flyer", "2D sprite (base character and posing)", "Flies in a wave pattern and swoops at the hero.", {
            visualHints: ["Bat with oversized wings", "Purple with yellow eyes"],
            animations: ["fly", "swoop", "defeated"],
            soundEffects: ["flap", "screech"],
            mechanics: { speed: 3 },
            parentId: "enemy"
          }),
          entity("coin", "Coin", "2D sprite (image to video)", "Collectible; 100 coins give an extra life.", {
            visualHints: ["Spinning gold coin", "Bright sparkle"],
            animations: ["spin", "collect"],
            soundEffects: ["collect"],
            mechanics: { value: 1 }
          }),
        ],
        globalSystems: ["Health and lives", "Checkpoints", "Coins and extra lives"],
        progressionAndEconomy: "Worlds unlock in order; collecting all hidden stars in a level unlocks a bonus level.",
        winLoseAndSaveRules: "Reach the goal flag to finish a level. Losing all hearts costs a life; losing all lives restarts the world. Progress saves after each level.",
        storyAndWorldSetting: "A small hero sets out across a colourful island to rescue friends captured by a grumpy wizard.",
        scopeAndMilestones: "Three worlds of four levels each. Milestone 1: one fully playable level with the hero and two enemies."
      };

    // Action RPG - third-person or isometric, singleplayer, global systems for stats, loot and progression.
    case "Action RPG":
      return {
        ...createEmptyDesign(),
        coreLoop: "Explore a zone, fight monsters in real time, collect loot and spend it to grow stronger.",
        designPillars: ["Satisfying, readable combat", "Loot worth looking at", "Meaningful character builds"],
        genre: "Action RPG",
        audience: "Teens and adults who enjoy combat and character building",
        tone: "Dark fantasy with moments of hope",
        perspective: "Isometric 3D with a fixed camera angle",
        controls: "Mouse and keyboard (click to move, keys for skills) or gamepad (stick to move, buttons for skills)",
        multiplayerModel: "Singleplayer",
        ui: { menus: ["Main menu", "Inventory", "Skill tree", "Map", "Pause menu"], hud: ["Health orb", "Mana orb", "Skill bar", "Experience bar", "Minimap"] },
        levels: [
          level("Village of Ashford", "Calm acoustic guitar and soft strings", ["Market square", "Blacksmith"]),
          level("Whispering Woods", "Mysterious woodwinds with low drums", ["Forest path", "Bandit camp", "Ancient shrine"]),
          level("Sunken Crypt", "Ominous choir and deep percussion", ["Catacombs", "Boss chamber"]),
        ],
        entities: [
          entity("hero", "Hero", "3D", "The player character, a wandering warrior who can learn magic.", {
            visualHints: ["Worn leather armour with a long cloak", "Sword and small round shield"],
            animations: ["idle", "run", "attack combo", "dodge roll", "cast", "death"],
            soundEffects: ["sword swing", "dodge", "spell cast"],
            mechanics: { HP: 100, mana: 50, strength: 10, level: 1 }
          }),
          entity("monster", "Monster", "None", "Base for all monsters; drops experience and loot when defeated.", {
            mechanics: { HP: 40, damage: 8, experience: 10 }
          }),
          entity("skeleton", "Skeleton warrior", "3D", "Slow but hits hard; reassembles once unless finished with fire.", {
            visualHints: ["Yellowed bones in rusty armour", "Glowing blue eye sockets"],
            animations: ["walk", "slash", "collapse", "reassemble"],
            soundEffects: ["rattle", "sword clang"],
            mechanics: { HP: 60, damage: 12 },
            parentId: "monster"
          }),
          entity("wolf", "Shadow wolf", "3D", "Fast pack hunter that circles before attacking.", {
            visualHints: ["Black fur fading into smoke", "Red eyes"],
            animations: ["run", "pounce", "howl", "death"],
            soundEffects: ["growl", "howl"],
            mechanics: { HP: 30, speed: 8 },
            parentId: "monster"
          }),
          entity("chest", "Treasure chest", "3D", "Holds random loot; rarer chests are found deeper in a zone.", {
            visualHints: ["Iron-bound wooden chest", "Golden glow when opened"],
            animations: ["closed", "open"],
            soundEffects: ["creak open", "coins"],
            mechanics: { lootRolls: 3 }
          }),
        ],
        globalSystems: ["Character stats", "Loot with rarity tiers", "Skill tree", "Experience and levels"],
        progressionAndEconomy: "Defeating monsters gives experience; each level grants a skill point. Gold buys and upgrades gear at the blacksmith.",
        winLoseAndSaveRules: "Defeat the final boss to finish the story. Dying returns the hero to the last shrine with a small gold penalty. The game saves at shrines and when leaving a zone.",
        storyAndWorldSetting: "A cursed kingdom where the dead are rising; the hero follows the trail of the curse to its source beneath an old crypt.",
        scopeAndMilestones: "Three zones and one final boss, about six hours of play. Milestone 1: the hero fighting two monster types in one zone."
      };

    // Roguelike - procedurally generated levels, single player, permadeath as the lose rule.
    case "Roguelike":
      return {
        ...createEmptyDesign(),
        coreLoop: "Descend through randomly generated floors, fight, pick up items that combine in new ways, and start over when you die.",
        designPillars: ["Every run is different", "Death teaches, not punishes", "Surprising item combinations"],
        genre: "Action roguelike",
        audience: "Players who enjoy challenge and replaying",
        tone: "Tense with dark humour",
        perspective: "Top-down 2D, one room on screen at a time",
        controls: "Gamepad (twin-stick) or keyboard and mouse (WASD to move, mouse to aim)",
        multiplayerModel: "Singleplayer",
        ui: { menus: ["Main menu", "Character select", "Pause menu", "Run summary"], hud: ["Hearts", "Item slots", "Floor minimap", "Key and coin counters"] },
        levels: [
          level("The Cellar", "Low, pulsing synth loop", ["Start room", "Treasure room", "Boss room"]),
          level("The Catacombs", "Eerie music box over distant drums", ["Start room", "Shop", "Boss room"]),
        ],
        entities: [
          entity("adventurer", "Adventurer", "2D sprite (base character and posing)", "The player character; starts each run with nothing but a dagger.", {
            visualHints: ["Hooded figure with a lantern", "Muted colours with a bright lantern glow"],
            animations: ["idle", "walk", "attack", "hurt", "death"],
            soundEffects: ["dagger swipe", "hurt", "pick up item"],
            mechanics: { HP: 6, damage: 3, speed: 5 }
          }),
          entity("enemy", "Enemy", "2D sprite (base character and posing)", "Base for all floor enemies; they get stronger on deeper floors.", {
            mechanics: { HP: 4, damage: 1 }
          }),
          entity("slime", "Slime", "2D sprite (base character and posing)", "Hops towards the player and splits in two when hit.", {
            visualHints: ["Green translucent blob", "Simple dot eyes"],
            animations: ["hop", "split", "death"],
            soundEffects: ["squelch"],
            mechanics: { HP: 3 },
            parentId: "enemy"
          }),
          entity("cultist", "Cultist", "2D sprite (base character and posing)", "Keeps its distance and casts slow fireballs.", {
            visualHints: ["Red robe with a hidden face", "Floating candle above the head"],
            animations: ["walk", "cast", "death"],
            soundEffects: ["chant", "fireball"],
            mechanics: { HP: 5, damage: 2 },
            parentId: "enemy"
          }),
          entity("relic", "Relic", "2D sprite (image to video)", "A passive item that changes how the run plays; found in treasure rooms.", {
            visualHints: ["Small glowing artefact on a stone pedestal"],
            animations: ["float", "pick up"],
            soundEffects: ["chime"],
            mechanics: { rarity: "common" }
          }),
        ],
        globalSystems: ["Procedural floor generation", "Item pool and synergies", "Permadeath", "Unlocks between runs"],
        progressionAndEconomy: "Coins buy items in shops during a run. Finishing runs and reaching new floors unlocks new characters and items for future runs.",
        winLoseAndSaveRules: "Permadeath: dying ends the run and everything found in it is lost, except unlocks. Beating the last floor's boss wins the run. A run can be suspended and resumed, but not reloaded.",
        storyAndWorldSetting: "Beneath an abandoned monastery lies a shifting maze, rebuilt every night by something that does not want to be found.",
        scopeAndMilestones: "Five floors with a boss each, 30 items and 8 enemy types. Milestone 1: generated rooms for one floor with two enemies."
      };

    // Survival crafting - open world with a single level, crafting and needs (hunger, warmth).
    case "Survival crafting":
      return {
        ...createEmptyDesign(),
        coreLoop: "Gather resources, craft tools and shelter, keep hunger and warmth up, and explore further each day.",
        designPillars: ["Every resource has a use", "Nature is beautiful and dangerous", "Your base reflects your journey"],
        genre: "Open-world survival crafting",
        audience: "Players who enjoy exploration, building and self-directed goals",
        tone: "Calm and lonely, turning tense at night",
        perspective: "Third-person 3D with a free camera",
        controls: "Keyboard and mouse (WASD, mouse look, hotbar keys) or gamepad",
        multiplayerModel: "Singleplayer, prepared for possible multiplayer later",
        ui: { menus: ["Main menu", "Inventory", "Crafting", "Map", "Pause menu"], hud: ["Health bar", "Hunger meter", "Warmth meter", "Hotbar", "Day and time"] },
        levels: [
          { name: "The Island", music: "Sparse piano and wind, changing with the time of day", areas: [
            { name: "Beach", areas: [] },
            { name: "Pine forest", areas: [] },
            { name: "Snowy mountain", music: "Cold, drifting synth pads", areas: [] },
          ] },
        ],
        entities: [
          entity("survivor", "Survivor", "3D", "The player character, stranded with nothing after a shipwreck.", {
            visualHints: ["Torn sailor clothes", "Improvised fur wrap once crafted"],
            animations: ["idle", "walk", "chop", "craft", "eat", "shiver"],
            soundEffects: ["footsteps on sand", "axe chop", "eat"],
            mechanics: { HP: 100, hunger: 100, warmth: 100 }
          }),
          entity("tree", "Pine tree", "3D", "Gives wood when chopped; regrows after a few days.", {
            visualHints: ["Tall pine with snow on the higher branches"],
            animations: ["sway", "fall"],
            soundEffects: ["creak", "fall"],
            mechanics: { wood: 5, hits: 4 }
          }),
          entity("wolf", "Wolf", "3D", "Hunts at night in pairs; can be scared off with fire.", {
            visualHints: ["Grey fur, lean and scarred"],
            animations: ["prowl", "attack", "flee", "death"],
            soundEffects: ["howl", "snarl"],
            mechanics: { HP: 40, damage: 10 }
          }),
          entity("campfire", "Campfire", "3D", "Crafted from wood and stone; warms, cooks food and keeps animals away.", {
            visualHints: ["Ring of stones", "Warm flickering light"],
            animations: ["burning", "embers"],
            soundEffects: ["crackle"],
            mechanics: { warmthRadius: 5, fuelMinutes: 10 }
          }),
        ],
        globalSystems: ["Crafting recipes", "Hunger", "Warmth", "Day and night cycle"],
        progressionAndEconomy: "Better tools unlock tougher resources: stone tools, then copper, then iron. Recipes are learned by finding materials for the first time.",
        winLoseAndSaveRules: "There is no fixed ending; an optional goal is building a boat to escape. Health drops when hunger or warmth reach zero, and death respawns you at your bed. The game saves when sleeping.",
        storyAndWorldSetting: "A remote northern island with a beach, forests and a frozen mountain, and ruins of people who tried to survive here before.",
        scopeAndMilestones: "One island with three biomes and about 40 recipes. Milestone 1: gather, craft a campfire and survive one night."
      };

    // Puzzle - single player, level-based, minimal entities.
    case "Puzzle":
      return {
        ...createEmptyDesign(),
        coreLoop: "Study a small board, push blocks to open the path, and solve the level in as few moves as possible.",
        designPillars: ["One new idea per level", "Clean, readable visuals", "Undo is always free"],
        genre: "Block-pushing puzzle",
        audience: "All ages; thoughtful players and short play sessions",
        tone: "Calm and quietly clever",
        perspective: "Top-down 2D on a grid",
        controls: "Keyboard, gamepad or touch swipes: move one tile at a time; undo and restart buttons",
        multiplayerModel: "Singleplayer",
        ui: { menus: ["Main menu", "Level select", "Pause menu", "Settings"], hud: ["Move counter", "Undo button", "Restart button"] },
        levels: [
          level("Garden", "Gentle marimba loop", ["Levels 1 to 10"]),
          level("Temple", "Soft harp and wind chimes", ["Levels 11 to 20"]),
        ],
        entities: [
          entity("pusher", "Pusher", "Vector", "The piece the player moves; it can push one block at a time.", {
            visualHints: ["Simple round character", "Clear facing direction"],
            animations: ["idle", "move", "push", "celebrate"],
            soundEffects: ["step", "push"],
            mechanics: { pushStrength: 1 }
          }),
          entity("block", "Block", "Vector", "A crate that slides one tile when pushed and stops at walls.", {
            visualHints: ["Wooden crate with clear edges"],
            animations: ["slide", "settle on target"],
            soundEffects: ["slide", "click into place"],
            mechanics: {}
          }),
          entity("target", "Target", "Vector", "A floor tile that lights up when a block rests on it; all lit opens the exit.", {
            visualHints: ["Glowing outline on the floor"],
            animations: ["off", "lit"],
            soundEffects: ["chime"],
            mechanics: {}
          }),
        ],
        globalSystems: ["Undo history", "Move counter", "Level unlocks"],
        progressionAndEconomy: "Solving a level unlocks the next; solving within the target move count earns a star. Stars unlock bonus levels.",
        winLoseAndSaveRules: "A level is won when every target holds a block. There is no losing: undo and restart are always available. Progress saves after each level.",
        storyAndWorldSetting: "A quiet garden temple where a small caretaker restores order, one tile at a time.",
        scopeAndMilestones: "40 levels in two worlds. Milestone 1: ten handmade levels with undo."
      };

    // Infinite runner - endless procedurally generated track, lane-based swipe or tap controls, score and progression.
    case "Infinite runner":
      return {
        ...createEmptyDesign(),
        coreLoop: "Run forward automatically, switch lanes, jump and slide past obstacles, grab coins and beat your best distance.",
        designPillars: ["Instant to learn", "Speed builds tension", "Always one more run"],
        genre: "Endless runner",
        audience: "Casual mobile players of all ages",
        tone: "Energetic and colourful",
        perspective: "Behind-the-character 3D, looking down the track",
        controls: "Touch swipes (left, right, up to jump, down to slide) or arrow keys",
        multiplayerModel: "Singleplayer",
        ui: { menus: ["Main menu", "Character shop", "Missions", "Settings"], hud: ["Distance", "Coin counter", "Active power-up timer", "Pause button"] },
        levels: [
          level("City rooftops", "Fast electronic beat that speeds up with the run", ["Rooftops", "Construction site", "Subway tunnel"]),
        ],
        entities: [
          entity("runner", "Runner", "3D", "The player character, always running forward in one of three lanes.", {
            visualHints: ["Sporty teen with headphones", "Bright sneakers"],
            animations: ["run", "jump", "slide", "lane switch", "crash"],
            soundEffects: ["footsteps", "jump", "crash"],
            mechanics: { lanes: 3, startSpeed: 10, maxSpeed: 25 }
          }),
          entity("obstacle", "Obstacle", "None", "Base for things to avoid; touching one ends the run.", {
            mechanics: { endsRun: 1 }
          }),
          entity("barrier", "Low barrier", "3D", "Blocks one lane at knee height; jump over it.", {
            visualHints: ["Striped construction barrier"],
            animations: ["static"],
            soundEffects: ["thud"],
            parentId: "obstacle"
          }),
          entity("train", "Train", "3D", "Fills a whole lane and moves towards the runner; switch lanes.", {
            visualHints: ["Long subway car with graffiti"],
            animations: ["moving"],
            soundEffects: ["horn", "rumble"],
            mechanics: { speed: 5 },
            parentId: "obstacle"
          }),
          entity("coin", "Coin", "3D", "Collected in lines along the lanes; spent in the shop.", {
            visualHints: ["Spinning gold coin"],
            animations: ["spin", "collect"],
            soundEffects: ["ding"],
            mechanics: { value: 1 }
          }),
          entity("magnet", "Coin magnet", "3D", "Power-up that pulls nearby coins in for a few seconds.", {
            visualHints: ["Red and silver horseshoe magnet"],
            animations: ["float", "collect"],
            soundEffects: ["power-up"],
            mechanics: { durationSeconds: 10 }
          }),
        ],
        globalSystems: ["Procedural track generation", "Score and distance", "Daily missions", "Power-ups"],
        progressionAndEconomy: "Coins buy new characters and longer power-ups. Missions raise a score multiplier.",
        winLoseAndSaveRules: "The run ends on the first crash; the score is the distance times the multiplier. Best scores and coins save automatically.",
        storyAndWorldSetting: "A street artist outruns security across a sprawling city, from the rooftops into the subway.",
        scopeAndMilestones: "One themed track with 10 obstacle patterns and 3 power-ups. Milestone 1: endless track with lane switching and one obstacle."
      };

    // Narrative adventure - story-led, branching structure, entities are mostly characters.
    case "Narrative adventure":
      return {
        ...createEmptyDesign(),
        coreLoop: "Explore a scene, talk to characters, choose what to say and do, and see the story branch from your choices.",
        designPillars: ["Choices with consequences", "Characters worth caring about", "Atmosphere over action"],
        genre: "Narrative adventure",
        audience: "Story-driven players, teens and adults",
        tone: "Mysterious and melancholic, with warmth",
        perspective: "Side-on 2D scenes with a slow-panning camera",
        controls: "Mouse or touch: click to walk and interact; dialogue choices with mouse, keys or gamepad",
        multiplayerModel: "Singleplayer",
        ui: { menus: ["Main menu", "Chapter select", "Journal", "Settings"], hud: ["Dialogue box", "Choice buttons", "Interaction prompt"] },
        levels: [
          level("Chapter 1: Arrival", "Soft piano with rain", ["Train station", "Lighthouse inn"]),
          level("Chapter 2: The Village", "Folk guitar with an uneasy undertone", ["Harbour", "Chapel", "Old library"]),
          level("Chapter 3: The Lighthouse", "Swelling strings", ["Stairs", "Lamp room"]),
        ],
        entities: [
          entity("mara", "Mara", "2D sprite (base character and posing)", "The player character, a journalist looking into her brother's disappearance.", {
            visualHints: ["Long grey coat and a camera bag", "Short dark hair, tired eyes"],
            animations: ["idle", "walk", "inspect", "talk"],
            soundEffects: ["footsteps", "camera shutter"],
            mechanics: { trust: 0 }
          }),
          entity("villager", "Villager", "2D sprite (base character and posing)", "Base for village characters; each remembers how Mara treated them.", {
            mechanics: { trust: 0 }
          }),
          entity("innkeeper", "Old Tomas", "2D sprite (base character and posing)", "The innkeeper, friendly but hiding what he saw that night.", {
            visualHints: ["Big beard, knitted sweater", "Holds a lantern"],
            animations: ["idle", "talk", "nervous"],
            soundEffects: ["chuckle"],
            parentId: "villager"
          }),
          entity("priest", "Sister Ines", "2D sprite (base character and posing)", "The village priest, who knows the old legend of the lighthouse.", {
            visualHints: ["Simple black habit", "Silver pendant"],
            animations: ["idle", "talk", "pray"],
            soundEffects: ["page turn"],
            parentId: "villager"
          }),
        ],
        globalSystems: ["Dialogue trees", "Choice memory and trust", "Journal of clues"],
        progressionAndEconomy: "Clues found and trust earned open new dialogue options and decide which of the endings is reachable.",
        winLoseAndSaveRules: "No losing; every chapter ends, but choices change who helps Mara and which of three endings plays. Autosave at each scene change.",
        storyAndWorldSetting: "A foggy fishing village on a northern coast, where a lighthouse that has not been lit for decades has started shining again.",
        scopeAndMilestones: "Three chapters and three endings, about three hours. Milestone 1: chapter 1 playable with branching dialogue."
      };

    // Top-down shooter - top-down perspective, session-based multiplayer as an optional choice.
    case "Top-down shooter":
      return {
        ...createEmptyDesign(),
        coreLoop: "Fight through waves of enemies, pick up weapons and upgrades, and clear the arena before moving on.",
        designPillars: ["Constant movement", "Weapons that feel distinct", "Screen-filling chaos that stays readable"],
        genre: "Top-down twin-stick shooter",
        audience: "Action fans who like fast sessions",
        tone: "Loud, neon and over the top",
        perspective: "Top-down 2D with a slightly zoomed-out camera",
        controls: "Gamepad (left stick to move, right stick to aim) or keyboard and mouse (WASD, mouse aim)",
        multiplayerModel: "Singleplayer, prepared for possible multiplayer later",
        ui: { menus: ["Main menu", "Loadout", "Pause menu", "Settings"], hud: ["Health bar", "Ammo", "Current weapon", "Wave counter", "Score"] },
        levels: [
          level("Neon District", "Driving synthwave", ["Street", "Parking garage"]),
          level("Factory", "Industrial techno", ["Assembly line", "Reactor core"]),
        ],
        entities: [
          entity("player", "Gunner", "2D sprite (base character and posing)", "The player character, a mercenary in a light combat suit.", {
            visualHints: ["Cyan visor and armour lights", "Bulky backpack"],
            animations: ["idle", "run", "shoot", "dash", "death"],
            soundEffects: ["blaster shot", "dash", "hurt"],
            mechanics: { HP: 100, speed: 6, dashCooldown: 2 }
          }),
          entity("enemy", "Drone", "2D sprite (base character and posing)", "Base for all robotic enemies.", {
            mechanics: { HP: 20, damage: 10, score: 100 }
          }),
          entity("grunt", "Grunt drone", "2D sprite (base character and posing)", "Rushes straight at the player in swarms.", {
            visualHints: ["Small red sphere with one eye"],
            animations: ["hover", "explode"],
            soundEffects: ["buzz", "explosion"],
            mechanics: { speed: 7 },
            parentId: "enemy"
          }),
          entity("turret", "Turret", "2D sprite (base character and posing)", "Stays in place and fires bursts at the player.", {
            visualHints: ["Armoured dome with twin barrels"],
            animations: ["aim", "fire", "destroyed"],
            soundEffects: ["burst fire"],
            mechanics: { HP: 60, damage: 15 },
            parentId: "enemy"
          }),
          entity("weapon-crate", "Weapon crate", "2D sprite (image to video)", "Drops a random new weapon when shot open.", {
            visualHints: ["Glowing yellow crate"],
            animations: ["idle glow", "open"],
            soundEffects: ["crate break"],
            mechanics: { HP: 10 }
          }),
        ],
        globalSystems: ["Health", "Weapons and ammo", "Score combo", "Wave spawning"],
        progressionAndEconomy: "Score earned in missions unlocks new weapons and suit upgrades for the loadout.",
        winLoseAndSaveRules: "Clear every wave to finish a level. Losing all health restarts the level. Unlocks save after each level.",
        storyAndWorldSetting: "A neon-lit megacity where a rogue AI has taken over the factories; a lone mercenary is hired to shut it down.",
        scopeAndMilestones: "Six levels and one boss, 8 weapons. Milestone 1: one arena with two enemy types and two weapons."
      };

    // Strategy - top-down or isometric, unit entities, progression and economy.
    case "Strategy":
      return {
        ...createEmptyDesign(),
        coreLoop: "Gather resources, build up a base, train units and command them to defeat the opponent.",
        designPillars: ["Clear counters between units", "Economy versus army decisions", "Readable battles"],
        genre: "Real-time strategy",
        audience: "Strategy fans who enjoy planning and multitasking",
        tone: "Grounded medieval fantasy",
        perspective: "Isometric 3D with a zoomable camera",
        controls: "Mouse and keyboard: box-select units, right-click to command, hotkeys for buildings",
        multiplayerModel: "Singleplayer, prepared for possible multiplayer later",
        ui: { menus: ["Main menu", "Campaign map", "Skirmish setup", "Pause menu"], hud: ["Resource bar", "Minimap", "Selected unit panel", "Build menu"] },
        levels: [
          level("Mission 1: The Valley", "Marching drums and brass", ["Home base", "Gold mine", "Enemy outpost"]),
          level("Mission 2: The River Crossing", "Tense strings", ["West bank", "Bridge", "East bank"]),
        ],
        entities: [
          entity("unit", "Unit", "None", "Base for all trainable units.", {
            mechanics: { HP: 50, cost: 50 }
          }),
          entity("worker", "Peasant", "3D", "Gathers gold and wood and constructs buildings.", {
            visualHints: ["Simple tunic, carries a pickaxe"],
            animations: ["walk", "mine", "build"],
            soundEffects: ["pickaxe", "hammer"],
            mechanics: { HP: 30, gatherRate: 5 },
            parentId: "unit"
          }),
          entity("spearman", "Spearman", "3D", "Cheap infantry, strong against cavalry.", {
            visualHints: ["Long spear and tall shield", "Blue tabard"],
            animations: ["walk", "thrust", "death"],
            soundEffects: ["march", "spear hit"],
            mechanics: { damage: 8, bonusVsCavalry: 2 },
            parentId: "unit"
          }),
          entity("knight", "Knight", "3D", "Fast, expensive cavalry, strong against archers.", {
            visualHints: ["Armoured horse with a banner"],
            animations: ["gallop", "charge", "death"],
            soundEffects: ["hooves", "charge cry"],
            mechanics: { HP: 120, damage: 14, cost: 150 },
            parentId: "unit"
          }),
          entity("town-hall", "Town hall", "3D", "Main building; trains peasants and stores resources.", {
            visualHints: ["Stone hall with a wooden roof and flags"],
            animations: ["construct", "idle", "destroyed"],
            soundEffects: ["bell"],
            mechanics: { HP: 1000 }
          }),
        ],
        globalSystems: ["Resources (gold, wood)", "Unit counters", "Fog of war", "Tech upgrades"],
        progressionAndEconomy: "Workers gather gold and wood to pay for buildings and units. Upgrades at the blacksmith improve all units of a type. The campaign unlocks new units mission by mission.",
        winLoseAndSaveRules: "Destroy the enemy town hall to win; losing yours loses the mission. Save anywhere in the campaign.",
        storyAndWorldSetting: "Two rival kingdoms fight over a fertile valley after their old peace treaty is broken.",
        scopeAndMilestones: "An eight-mission campaign plus skirmish against the AI. Milestone 1: gather, build and fight in one map against a simple AI."
      };

    // Idle or clicker - single player, progression and economy as the core loop.
    case "Idle or clicker":
      return {
        ...createEmptyDesign(),
        coreLoop: "Tap to earn, spend earnings on upgrades that earn automatically, and reset for a permanent bonus.",
        designPillars: ["Numbers that always go up", "Satisfying feedback for every tap", "Progress even while away"],
        genre: "Idle clicker",
        audience: "Casual players who play in short bursts",
        tone: "Cosy and whimsical",
        perspective: "Single 2D screen",
        controls: "Mouse or touch: tap the main object, tap upgrades to buy",
        multiplayerModel: "Singleplayer",
        ui: { menus: ["Upgrade shop", "Achievements", "Prestige", "Settings"], hud: ["Cookie counter", "Cookies per second", "Upgrade list"] },
        levels: [
          level("The Bakery", "Light jazzy loop", ["Kitchen", "Shop front"]),
        ],
        entities: [
          entity("cookie", "Giant cookie", "Vector", "The main object; each tap bakes cookies.", {
            visualHints: ["Huge chocolate chip cookie", "Crumbs fly off when tapped"],
            animations: ["idle wobble", "tap squash"],
            soundEffects: ["crunch"],
            mechanics: { cookiesPerTap: 1 }
          }),
          entity("helper", "Helper", "Vector", "Base for upgrades that bake cookies automatically.", {
            mechanics: { cookiesPerSecond: 1, cost: 15 }
          }),
          entity("grandma", "Grandma", "Vector", "A cheap early helper who bakes slowly.", {
            visualHints: ["Smiling grandma with an apron and rolling pin"],
            animations: ["baking"],
            soundEffects: ["oven ding"],
            mechanics: { cookiesPerSecond: 1, cost: 15 },
            parentId: "helper"
          }),
          entity("factory", "Cookie factory", "Vector", "An expensive helper that bakes in bulk.", {
            visualHints: ["Chimney puffing cookie-shaped smoke"],
            animations: ["working"],
            soundEffects: ["machine hum"],
            mechanics: { cookiesPerSecond: 50, cost: 5000 },
            parentId: "helper"
          }),
        ],
        globalSystems: ["Currency and upgrades", "Offline earnings", "Prestige reset", "Achievements"],
        progressionAndEconomy: "Helper costs grow by 15% per purchase. Prestige resets the bakery in exchange for golden cookies that multiply all future earnings.",
        winLoseAndSaveRules: "No winning or losing; goals are achievements and milestones. The game saves every few seconds and calculates offline earnings on return.",
        storyAndWorldSetting: "A tiny bakery that grows into a cookie empire spanning the whole town.",
        scopeAndMilestones: "10 helpers, 50 upgrades and one prestige layer. Milestone 1: tapping, three helpers and saving."
      };

    // Multiplayer arena - session-based multiplayer, character entities, a win condition per match.
    case "Multiplayer arena":
      return {
        ...createEmptyDesign(),
        coreLoop: "Pick a hero, fight other players in short matches, and win by scoring the most knockouts before time runs out.",
        designPillars: ["Easy to pick up, deep to master", "Heroes with clear roles", "Matches under ten minutes"],
        genre: "Multiplayer arena brawler",
        audience: "Competitive and social players, teens and up",
        tone: "Colourful, energetic and competitive",
        perspective: "Third-person 3D with a top-down tilted camera",
        controls: "Gamepad or keyboard and mouse: move, basic attack, two abilities, ultimate",
        multiplayerModel: "Session-based multiplayer",
        ui: { menus: ["Main menu", "Hero select", "Matchmaking", "Match results", "Settings"], hud: ["Health bar", "Ability cooldowns", "Team scores", "Match timer", "Kill feed"] },
        levels: [
          level("Sky Temple", "Heroic electronic orchestral", ["Central platform", "East bridge", "West bridge"]),
          level("Junkyard", "Gritty rock", ["Crusher", "Scrap towers"]),
        ],
        entities: [
          entity("hero", "Hero", "None", "Base for all playable heroes.", {
            mechanics: { HP: 200, speed: 6, respawnSeconds: 5 }
          }),
          entity("brawler", "Brawler", "3D", "A tough close-range fighter who charges into groups.", {
            visualHints: ["Huge gauntlets", "Heavy armour with orange accents"],
            animations: ["idle", "run", "punch combo", "ground slam", "knocked out"],
            soundEffects: ["punch", "slam", "battle cry"],
            mechanics: { HP: 300, speed: 5 },
            parentId: "hero"
          }),
          entity("sniper", "Sniper", "3D", "A fragile long-range hero who controls open areas.", {
            visualHints: ["Long rifle, hooded cloak", "Glowing scope"],
            animations: ["idle", "run", "aim", "shoot", "knocked out"],
            soundEffects: ["rifle shot", "reload"],
            mechanics: { HP: 150, range: 20 },
            parentId: "hero"
          }),
          entity("healer", "Medic", "3D", "Supports the team with healing zones.", {
            visualHints: ["White and green suit", "Floating drone companion"],
            animations: ["idle", "run", "heal", "knocked out"],
            soundEffects: ["heal pulse"],
            mechanics: { healPerSecond: 20 },
            parentId: "hero"
          }),
        ],
        globalSystems: ["Matchmaking", "Hero abilities and cooldowns", "Team scoring", "Player ranks"],
        progressionAndEconomy: "Playing matches earns experience and cosmetic rewards; ranked play has seasonal tiers. All heroes are unlocked, so progress never gives a power advantage.",
        winLoseAndSaveRules: "Each match lasts five minutes: the team with the most knockouts wins; a tie goes to sudden death. Profiles and ranks are stored on the server.",
        storyAndWorldSetting: "Champions from different worlds are summoned to floating arenas to compete in an endless tournament.",
        scopeAndMilestones: "Six heroes and three arenas. Milestone 1: two heroes fighting in one arena over the local network."
      };

    // MMO - MMO with a server, persistent world, global systems, progression and economy.
    case "MMO":
      return {
        ...createEmptyDesign(),
        coreLoop: "Quest and fight alongside other players, gather and trade, and grow your character in a shared, persistent world.",
        designPillars: ["A world that feels alive", "Playing together beats playing alone", "Many ways to progress"],
        genre: "Fantasy MMORPG",
        audience: "Players who enjoy long-term progression and community",
        tone: "Adventurous high fantasy",
        perspective: "Third-person 3D with a free camera",
        controls: "Keyboard and mouse: WASD movement, mouse look, numbered ability bar",
        multiplayerModel: "MMO with a server",
        ui: { menus: ["Character select", "Inventory", "Quest log", "Guild", "Map"], hud: ["Health and mana bars", "Ability bar", "Chat", "Minimap", "Party frames"] },
        levels: [
          level("Starting vale", "Warm pastoral orchestra", ["Farmstead", "Riverside town"]),
          level("Kingdom capital", "Grand brass fanfare", ["Market district", "Castle", "Auction house"]),
          level("Wildlands", "Wild drums and horns", ["Goblin camps", "Dragon's peak"]),
        ],
        entities: [
          entity("adventurer", "Adventurer", "3D", "The player character; players choose a class and appearance.", {
            visualHints: ["Customisable face, hair and armour", "Class-specific weapon"],
            animations: ["idle", "run", "attack", "cast", "emote wave", "mount"],
            soundEffects: ["footsteps", "level up"],
            mechanics: { HP: 100, mana: 100, level: 1 }
          }),
          entity("npc", "Townsperson", "None", "Base for non-player characters in towns.", {
            mechanics: { interactable: 1 }
          }),
          entity("quest-giver", "Quest giver", "3D", "Offers quests, marked by a floating symbol.", {
            visualHints: ["Golden exclamation mark above the head"],
            animations: ["idle", "talk", "point"],
            soundEffects: ["greeting"],
            parentId: "npc"
          }),
          entity("merchant", "Merchant", "3D", "Buys and sells common goods.", {
            visualHints: ["Stall with colourful awning"],
            animations: ["idle", "haggle"],
            soundEffects: ["coin purse"],
            parentId: "npc"
          }),
          entity("goblin", "Goblin raider", "3D", "Common enemy in the wildlands; travels in groups.", {
            visualHints: ["Green skin, patchwork armour", "Crude axe"],
            animations: ["walk", "attack", "taunt", "death"],
            soundEffects: ["cackle", "axe hit"],
            mechanics: { HP: 80, damage: 10, level: 5 }
          }),
        ],
        globalSystems: ["Classes and levels", "Quests", "Player trading and auction house", "Guilds and parties"],
        progressionAndEconomy: "Experience from quests and monsters raises level and unlocks abilities. Gathering and crafting supply a player-driven economy through the auction house.",
        winLoseAndSaveRules: "No overall win; goals are levels, gear, achievements and group dungeons. Death sends the player to the nearest graveyard with a short penalty. All progress is saved on the server.",
        storyAndWorldSetting: "A kingdom recovering from an ancient war, now threatened by dragons returning to the wildlands.",
        scopeAndMilestones: "Three zones, four classes and one group dungeon. Milestone 1: two players fighting goblins together on a test server."
      };

    default:
      throw new Error(`Preset "${name}" not found`);
  }
}
