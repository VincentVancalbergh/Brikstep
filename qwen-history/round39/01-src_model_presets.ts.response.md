### FILE: src/model/presets.ts

```typescript
// This file contains preset game designs that serve as starting points for users.
// Each preset pre-fills the Game Design fields with specific values, which users can then modify as needed.
// Presets are listed in the README's Presets section.

import { DesignDocument, Entity, VisualType, createEmptyDesign } from "./designDocument";

/**
 * Helper function to create an entity with default values.
 * @param id - The unique identifier for the entity.
 * @param name - The name of the entity.
 * @param visualType - The visual representation type of the entity.
 * @param description - A brief description of the entity.
 * @param details - Optional details including visual hints, animations, sound effects, mechanics, and parent ID.
 * @returns An Entity object with the provided details.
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
  switch (name) {
    // Blank - No predefined settings, serves as a clean slate.
    case "Blank":
      return createEmptyDesign();
    
    // Platformer - side-on, singleplayer, levels with music, HP and lives.
    case "Platformer":
      return {
        ...createEmptyDesign(),
        coreLoop: "Jumping and avoiding obstacles",
        designPillars: ["Responsive controls", "Smooth platforming", "Engaging level design"],
        genre: "Platformer",
        audience: "Casual and hardcore gamers",
        tone: "Exciting and challenging",
        perspective: "side-on",
        controls: "Keyboard",
        multiplayerModel: "Singleplayer",
        ui: {
          menus: ["Main menu", "Pause menu", "Settings"],
          hud: ["Health bar", "Score", "Lives counter"]
        },
        levels: [
          {
            name: "Level 1",
            areas: [{ name: "Area 1", subareas: [] }],
            music: "Upbeat chiptune with a fast tempo"
          },
          {
            name: "Level 2",
            areas: [{ name: "Area 2", subareas: [] }],
            music: "Energetic synthwave with a catchy rhythm"
          }
        ],
        entities: [
          entity("player", "Player", "2D sprite (base character and posing)", "The main character", {
            visualHints: ["Running", "Jumping", "Crouching"],
            animations: ["idle", "run", "jump", "crouch"],
            soundEffects: ["footstep", "jump", "land"],
            mechanics: { HP: 100, lives: 3 }
          }),
          entity("enemy", "Enemy", "2D sprite (base character and posing)", "A generic enemy", {
            visualHints: ["Walking", "Attacking", "Taking damage"],
            animations: ["idle", "walk", "attack", "hurt"],
            soundEffects: ["growl", "attack", "hurt"],
            mechanics: { HP: 50, speed: 2 }
          })
        ],
        globalSystems: ["HP", "lives"],
        progressionAndEconomy: "Collect items, level up",
        winLoseAndSaveRules: "Lose all lives",
        storyAndWorldSetting: "A platformer game",
        scopeAndMilestones: "10 levels"
      };
    
    // Action RPG - third-person or isometric, singleplayer, global systems stats, loot and progression.
    case "Action RPG":
      return {
        ...createEmptyDesign(),
        coreLoop: "Exploring, battling, and leveling up",
        designPillars: ["Dynamic combat", "Rich character progression", "Engaging story"],
        genre: "Action RPG",
        audience: "RPG enthusiasts",
        tone: "Serious and immersive",
        perspective: "third-person or isometric",
        controls: "Keyboard",
        multiplayerModel: "Singleplayer",
        ui: {
          menus: ["Main menu", "Pause menu", "Inventory", "Character screen"],
          hud: ["Health bar", "Mana bar", "Experience bar"]
        },
        levels: [
          {
            name: "Level 1",
            areas: [{ name: "Area 1", subareas: [] }],
            music: "Melodic orchestral with a heroic feel"
          },
          {
            name: "Level 2",
            areas: [{ name: "Area 2", subareas: [] }],
            music: "Epic fantasy with a dark undertone"
          }
        ],
        entities: [
          entity("player", "Player", "3D", "The main character", {
            visualHints: ["Running", "Attacking", "Casting spells"],
            animations: ["idle", "run", "attack", "cast"],
            soundEffects: ["footstep", "attack", "spell"],
            mechanics: { HP: 100, mana: 50 }
          }),
          entity("enemy", "Enemy", "3D", "A generic enemy", {
            visualHints: ["Walking", "Attacking", "Taking damage"],
            animations: ["idle", "walk", "attack", "hurt"],
            soundEffects: ["growl", "attack", "hurt"],
            mechanics: { HP: 50, speed: 2 }
          })
        ],
        globalSystems: ["stats", "loot", "progression"],
        progressionAndEconomy: "Level up, gain new abilities",
        winLoseAndSaveRules: "Defeat the final boss",
        storyAndWorldSetting: "An RPG game",
        scopeAndMilestones: "10 levels"
      };
    
    // Roguelike - procedurally generated levels, singleplayer, permadeath as the lose rule.
    case "Roguelike":
      return {
        ...createEmptyDesign(),
        coreLoop: "Exploring, battling, and surviving",
        designPillars: ["Permadeath", "Random level generation", "Challenging gameplay"],
        genre: "Roguelike",
        audience: "Hardcore gamers",
        tone: "Intense and unpredictable",
        perspective: "top-down or isometric",
        controls: "Keyboard",
        multiplayerModel: "Singleplayer",
        ui: {
          menus: ["Main menu", "Pause menu", "Inventory"],
          hud: ["Health bar", "Score"]
        },
        levels: [
          {
            name: "Level 1",
            areas: [{ name: "Area 1", subareas: [] }],
            music: "Dark ambient with a suspenseful rhythm"
          },
          {
            name: "Level 2",
            areas: [{ name: "Area 2", subareas: [] }],
            music: "Eerie electronic with a haunting melody"
          }
        ],
        entities: [
          entity("player", "Player", "2D sprite (base character and posing)", "The main character", {
            visualHints: ["Running", "Attacking", "Taking damage"],
            animations: ["idle", "run", "attack", "hurt"],
            soundEffects: ["footstep", "attack", "hurt"],
            mechanics: { HP: 100 }
          }),
          entity("enemy", "Enemy", "2D sprite (base character and posing)", "A generic enemy", {
            visualHints: ["Walking", "Attacking", "Taking damage"],
            animations: ["idle", "walk", "attack", "hurt"],
            soundEffects: ["growl", "attack", "hurt"],
            mechanics: { HP: 50, speed: 2 }
          })
        ],
        globalSystems: ["permadeath"],
        progressionAndEconomy: "Randomly generated levels",
        winLoseAndSaveRules: "Die and restart",
        storyAndWorldSetting: "A roguelike game",
        scopeAndMilestones: "Procedurally generated levels"
      };
    
    // Survival crafting - open world with a single level, crafting and needs (hunger, warmth) as global systems.
    case "Survival crafting":
      return {
        ...createEmptyDesign(),
        coreLoop: "Crafting, gathering resources, and surviving",
        designPillars: ["Resource management", "Crafting", "Survival mechanics"],
        genre: "Survival crafting",
        audience: "Casual and hardcore gamers",
        tone: "Stressful and rewarding",
        perspective: "top-down",
        controls: "Keyboard",
        multiplayerModel: "Singleplayer",
        ui: {
          menus: ["Main menu", "Pause menu", "Inventory", "Crafting menu"],
          hud: ["Health bar", "Hunger meter", "Warmth meter"]
        },
        levels: [
          {
            name: "World",
            areas: [{ name: "Area 1", subareas: [] }],
            music: "Relaxed ambient with a soothing melody"
          }
        ],
        entities: [
          entity("player", "Player", "2D sprite (base character and posing)", "The main character", {
            visualHints: ["Walking", "Crafting", "Taking damage"],
            animations: ["idle", "run", "craft", "hurt"],
            soundEffects: ["footstep", "craft", "hurt"],
            mechanics: { hunger: 100, warmth: 100 }
          }),
          entity("resource", "Resource", "2D sprite (image to video)", "A resource to gather", {
            visualHints: ["Visible in the environment"],
            animations: [],
            soundEffects: [],
            mechanics: {}
          })
        ],
        globalSystems: ["crafting", "hunger", "warmth"],
        progressionAndEconomy: "Craft items to survive",
        winLoseAndSaveRules: "Starve or freeze",
        storyAndWorldSetting: "A survival crafting game",
        scopeAndMilestones: "Open world"
      };
    
    // Puzzle - Singleplayer, level-based, minimal entities (3).
    case "Puzzle":
      return {
        ...createEmptyDesign(),
        coreLoop: "Solving puzzles",
        designPillars: ["Logical challenges", "Visual puzzles", "Engaging gameplay"],
        genre: "Puzzle",
        audience: "Casual and hardcore gamers",
        tone: "Challenging and rewarding",
        perspective: "top-down",
        controls: "Keyboard",
        multiplayerModel: "Singleplayer",
        ui: {
          menus: ["Main menu", "Pause menu"],
          hud: ["Timer", "Moves counter"]
        },
        levels: [
          {
            name: "Level 1",
            areas: [{ name: "Area 1", subareas: [] }],
            music: "Relaxed ambient with a soothing melody"
          },
          {
            name: "Level 2",
            areas: [{ name: "Area 2", subareas: [] }],
            music: "Relaxed ambient with a soothing melody"
          }
        ],
        entities: [
          entity("player", "Player", "2D sprite (base character and posing)", "The main character", {
            visualHints: ["Walking", "Interacting with puzzles"],
            animations: ["idle", "run", "interact"],
            soundEffects: ["footstep", "interact"],
            mechanics: {}
          }),
          entity("puzzle", "Puzzle", "2D sprite (image to video)", "A puzzle to solve", {
            visualHints: ["Visible in the environment"],
            animations: [],
            soundEffects: [],
            mechanics: {}
          })
        ],
        globalSystems: [],
        progressionAndEconomy: "Solve puzzles",
        winLoseAndSaveRules: "Complete all puzzles",
        storyAndWorldSetting: "A puzzle game",
        scopeAndMilestones: "10 levels"
      };
    
    // Infinite runner - side-on or behind-the-character, singleplayer, endless procedurally generated track, lane-based swipe or tap controls, score and progression.
    case "Infinite runner":
      return {
        ...createEmptyDesign(),
        coreLoop: "Running, avoiding obstacles, and collecting items",
        designPillars: ["Smooth running", "Challenging obstacles", "Engaging progression"],
        genre: "Infinite runner",
        audience: "Casual and hardcore gamers",
        tone: "Exciting and fast-paced",
        perspective: "side-on or behind-the-character",
        controls: "Keyboard or touch",
        multiplayerModel: "Singleplayer",
        ui: {
          menus: ["Main menu", "Pause menu"],
          hud: ["Score", "Progress bar"]
        },
        levels: [
          {
            name: "Track",
            areas: [{ name: "Area 1", subareas: [] }],
            music: "Upbeat chiptune with a fast tempo"
          }
        ],
        entities: [
          entity("player", "Player", "2D sprite (base character and posing)", "The main character", {
            visualHints: ["Running", "Jumping", "Avoiding obstacles"],
            animations: ["idle", "run", "jump", "hurt"],
            soundEffects: ["footstep", "jump", "hurt"],
            mechanics: { score: 0, progression: 0 }
          }),
          entity("obstacle", "Obstacle", "2D sprite (image to video)", "An obstacle to avoid", {
            visualHints: ["Visible in the environment"],
            animations: [],
            soundEffects: [],
            mechanics: {}
          }),
          entity("collectible", "Collectible", "2D sprite (image to video)", "A collectible item", {
            visualHints: ["Visible in the environment"],
            animations: [],
            soundEffects: [],
            mechanics: {}
          }),
          entity("power-up", "Power-up", "2D sprite (image to video)", "A power-up item", {
            visualHints: ["Visible in the environment"],
            animations: [],
            soundEffects: [],
            mechanics: {}
          })
        ],
        globalSystems: ["score", "progression"],
        progressionAndEconomy: "Collect power-ups, avoid obstacles",
        winLoseAndSaveRules: "Avoid all obstacles",
        storyAndWorldSetting: "An infinite runner game",
        scopeAndMilestones: "Endless track"
      };
    
    // Narrative adventure - story-led, branching structure, entities are mostly characters.
    case "Narrative adventure":
      return {
        ...createEmptyDesign(),
        coreLoop: "Exploring, interacting, and progressing through a story",
        designPillars: ["Branching story", "Character interactions", "Engaging narrative"],
        genre: "Narrative adventure",
        audience: "Casual and hardcore gamers",
        tone: "Engaging and immersive",
        perspective: "top-down",
        controls: "Keyboard",
        multiplayerModel: "Singleplayer",
        ui: {
          menus: ["Main menu", "Pause menu", "Inventory"],
          hud: ["Health bar", "Quest log"]
        },
        levels: [
          {
            name: "Level 1",
            areas: [{ name: "Area 1", subareas: [] }],
            music: "Melodic orchestral with a heroic feel"
          },
          {
            name: "Level 2",
            areas: [{ name: "Area 2", subareas: [] }],
            music: "Epic fantasy with a dark undertone"
          }
        ],
        entities: [
          entity("player", "Player", "2D sprite (base character and posing)", "The main character", {
            visualHints: ["Walking", "Talking", "Exploring"],
            animations: ["idle", "run", "talk", "explore"],
            soundEffects: ["footstep", "talk", "explore"],
            mechanics: {}
          }),
          entity("npc", "NPC", "2D sprite (base character and posing)", "A non-playable character", {
            visualHints: ["Standing", "Talking", "Reacting"],
            animations: ["idle", "talk", "react"],
            soundEffects: ["talk", "react"],
            mechanics: {}
          })
        ],
        globalSystems: [],
        progressionAndEconomy: "Explore and interact",
        winLoseAndSaveRules: "Complete the story",
        storyAndWorldSetting: "A narrative adventure game",
        scopeAndMilestones: "Branching structure"
      };
    
    // Top-down shooter - top-down, "Singleplayer, prepared for possible multiplayer later" (session-based multiplayer is optional).
    case "Top-down shooter":
      return {
        ...createEmptyDesign(),
        coreLoop: "Shooting enemies and collecting items",
        designPillars: ["Responsive controls", "Smooth shooting mechanics", "Engaging combat"],
        genre: "Top-down shooter",
        audience: "Casual and hardcore gamers",
        tone: "Exciting and fast-paced",
        perspective: "top-down",
        controls: "Keyboard",
        multiplayerModel: "Singleplayer, prepared for possible multiplayer later",
        ui: {
          menus: ["Main menu", "Pause menu", "Inventory"],
          hud: ["Health bar", "Score", "Ammo counter"]
        },
        levels: [
          {
            name: "Level 1",
            areas: [{ name: "Area 1", subareas: [] }],
            music: "Upbeat chiptune with a fast tempo"
          },
          {
            name: "Level 2",
            areas: [{ name: "Area 2", subareas: [] }],
            music: "Energetic synthwave with a catchy rhythm"
          }
        ],
        entities: [
          entity("player", "Player", "2D sprite (base character and posing)", "The main character", {
            visualHints: ["Shooting", "Moving", "Taking damage"],
            animations: ["idle", "run", "shoot", "hurt"],
            soundEffects: ["footstep", "shoot", "hurt"],
            mechanics: { HP: 100 }
          }),
          entity("enemy", "Enemy", "2D sprite (base character and posing)", "A generic enemy", {
            visualHints: ["Shooting", "Moving", "Taking damage"],
            animations: ["idle", "run", "shoot", "hurt"],
            soundEffects: ["growl", "shoot", "hurt"],
            mechanics: { HP: 50, speed: 2 }
          })
        ],
        globalSystems: ["HP"],
        progressionAndEconomy: "Kill enemies, collect items",
        winLoseAndSaveRules: "Defeat all enemies",
        storyAndWorldSetting: "A top-down shooter game",
        scopeAndMilestones: "10 levels"
      };
    
    // Strategy - top-down or isometric, unit entities, progression and economy.
    case "Strategy":
      return {
        ...createEmptyDesign(),
        coreLoop: "Building units, managing resources, and battling opponents",
        designPillars: ["Resource management", "Unit customization", "Engaging battles"],
        genre: "Strategy",
        audience: "Strategy enthusiasts",
        tone: "Serious and immersive",
        perspective: "top-down or isometric",
        controls: "Keyboard",
        multiplayerModel: "Session-based multiplayer",
        ui: {
          menus: ["Main menu", "Pause menu", "Inventory", "Unit selection"],
          hud: ["Resource bar", "Unit health bars"]
        },
        levels: [
          {
            name: "Level 1",
            areas: [{ name: "Area 1", subareas: [] }],
            music: "Melodic orchestral with a heroic feel"
          },
          {
            name: "Level 2",
            areas: [{ name: "Area 2", subareas: [] }],
            music: "Epic fantasy with a dark undertone"
          }
        ],
        entities: [
          entity("player", "Player", "3D", "The main character", {
            visualHints: ["Building units", "Managing resources", "Battling opponents"],
            animations: ["idle", "build", "manage", "battle"],
            soundEffects: ["build", "manage", "battle"],
            mechanics: { HP: 100 }
          }),
          entity("enemy", "Enemy", "3D", "A generic enemy", {
            visualHints: ["Building units", "Managing resources", "Battling opponents"],
            animations: ["idle", "build", "manage", "battle"],
            soundEffects: ["build", "manage", "battle"],
            mechanics: { HP: 50, speed: 2 }
          })
        ],
        globalSystems: ["HP"],
        progressionAndEconomy: "Build units, manage resources",
        winLoseAndSaveRules: "Defeat the enemy",
        storyAndWorldSetting: "A strategy game",
        scopeAndMilestones: "10 levels"
      };
    
    // Idle or clicker - Singleplayer, progression and economy as the core loop.
    case "Idle or clicker":
      return {
        ...createEmptyDesign(),
        coreLoop: "Clicking to progress and earn resources",
        designPillars: ["Simple mechanics", "Progression through clicking", "Engaging economy"],
        genre: "Idle or clicker",
        audience: "Casual gamers",
        tone: "Relaxed and engaging",
        perspective: "top-down",
        controls: "Mouse",
        multiplayerModel: "Singleplayer",
        ui: {
          menus: ["Main menu", "Pause menu"],
          hud: ["Score", "Resource bar"]
        },
        levels: [
          {
            name: "Level 1",
            areas: [{ name: "Area 1", subareas: [] }],
            music: "Relaxed ambient with a soothing melody"
          }
        ],
        entities: [
          entity("player", "Player", "2D sprite (base character and posing)", "The main character", {
            visualHints: ["Clicking", "Progressing", "Earning resources"],
            animations: ["idle", "click", "progress"],
            soundEffects: ["click", "progress"],
            mechanics: { score: 0 }
          }),
          entity("resource", "Resource", "2D sprite (image to video)", "A resource to earn", {
            visualHints: ["Visible in the environment"],
            animations: [],
            soundEffects: [],
            mechanics: {}
          })
        ],
        globalSystems: ["score"],
        progressionAndEconomy: "Click to progress",
        winLoseAndSaveRules: "Reach a high score",
        storyAndWorldSetting: "An idle or clicker game",
        scopeAndMilestones: "High score"
      };
    
    // Multiplayer arena - "Session-based multiplayer", character entities, a win condition per match.
    case "Multiplayer arena":
      return {
        ...createEmptyDesign(),
        coreLoop: "Fighting opponents and collecting items",
        designPillars: ["Responsive controls", "Smooth combat mechanics", "Engaging battles"],
        genre: "Multiplayer arena",
        audience: "Casual and hardcore gamers",
        tone: "Exciting and fast-paced",
        perspective: "top-down",
        controls: "Keyboard",
        multiplayerModel: "Session-based multiplayer",
        ui: {
          menus: ["Main menu", "Pause menu", "Inventory"],
          hud: ["Health bar", "Score", "Ammo counter"]
        },
        levels: [
          {
            name: "Arena",
            areas: [{ name: "Area 1", subareas: [] }],
            music: "Upbeat chiptune with a fast tempo"
          }
        ],
        entities: [
          entity("player", "Player", "2D sprite (base character and posing)", "The main character", {
            visualHints: ["Shooting", "Moving", "Taking damage"],
            animations: ["idle", "run", "shoot", "hurt"],
            soundEffects: ["footstep", "shoot", "hurt"],
            mechanics: { HP: 100 }
          }),
          entity("enemy", "Enemy", "2D sprite (base character and posing)", "A generic enemy", {
            visualHints: ["Shooting", "Moving", "Taking damage"],
            animations: ["idle", "run", "shoot", "hurt"],
            soundEffects: ["growl", "shoot", "hurt"],
            mechanics: { HP: 50, speed: 2 }
          })
        ],
        globalSystems: ["HP"],
        progressionAndEconomy: "Fight opponents, collect items",
        winLoseAndSaveRules: "Win the match",
        storyAndWorldSetting: "A multiplayer arena game",
        scopeAndMilestones: "Matches"
      };
    
    // MMO - "MMO with a server", persistent world, global systems, progression and economy.
    case "MMO":
      return {
        ...createEmptyDesign(),
        coreLoop: "Exploring, interacting, and progressing in a persistent world",
        designPillars: ["Persistent world", "Rich character progression", "Engaging social interactions"],
        genre: "MMO",
        audience: "MMO enthusiasts",
        tone: "Serious and immersive",
        perspective: "top-down or isometric",
        controls: "Keyboard",
        multiplayerModel: "MMO with a server",
        ui: {
          menus: ["Main menu", "Pause menu", "Inventory", "Character screen"],
          hud: ["Health bar", "Mana bar", "Experience bar"]
        },
        levels: [
          {
            name: "World",
            areas: [{ name: "Area 1", subareas: [] }],
            music: "Melodic orchestral with a heroic feel"
          }
        ],
        entities: [
          entity("player", "Player", "3D", "The main character", {
            visualHints: ["Exploring", "Interacting", "Progressing"],
            animations: ["idle", "run", "interact", "progress"],
            soundEffects: ["footstep", "interact", "progress"],
            mechanics: { HP: 100 }
          }),
          entity("npc", "NPC", "3D", "A non-playable character", {
            visualHints: ["Standing", "Talking", "Reacting"],
            animations: ["idle", "talk", "react"],
            soundEffects: ["talk", "react"],
            mechanics: {}
          })
        ],
        globalSystems: ["HP"],
        progressionAndEconomy: "Explore, interact, collect items",
        winLoseAndSaveRules: "Complete quests",
        storyAndWorldSetting: "An MMO game",
        scopeAndMilestones: "Persistent world"
      };
    
    default:
      throw new Error(`Preset "${name}" not found`);
  }
}
```

<!-- done: tokens=5952 seconds=1268 -->
