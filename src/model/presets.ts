// This file contains preset game designs that serve as starting points for users.
// Each preset pre-fills the Game Design fields with specific values, which users can then modify as needed.
// Presets are listed in the README's Presets section.

import { DesignDocument, createEmptyDesign } from "./designDocument";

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
        perspective: "side-on",
        multiplayerModel: "Singleplayer",
        levels: [{ name: "Level 1", areas: [{ name: "Area 1", subareas: [] }] }],
        entities: [
          {
            id: "player",
            name: "Player",
            description: "The main character",
            visualHints: [],
            animations: [],
            soundEffects: [],
            mechanics: { HP: 100, lives: 3 }
          }
        ],
        globalSystems: ["HP", "lives"],
        progressionAndEconomy: "Collect items, level up",
        winLoseAndSaveRules: "Lose all lives",
        storyAndWorldSetting: "A platformer game",
        scopeAndMilestones: "10 levels"
      };
    
    // Action RPG - third-person or isometric, singleplayer, levels with music, HP and mana.
    case "Action RPG":
      return {
        ...createEmptyDesign(),
        perspective: "third-person or isometric",
        multiplayerModel: "Singleplayer",
        levels: [{ name: "Level 1", areas: [{ name: "Area 1", subareas: [] }] }],
        entities: [
          {
            id: "player",
            name: "Player",
            description: "The main character",
            visualHints: [],
            animations: [],
            soundEffects: [],
            mechanics: { HP: 100, mana: 50 }
          }
        ],
        globalSystems: ["stats", "loot", "progression"],
        progressionAndEconomy: "Level up, gain new abilities",
        winLoseAndSaveRules: "Defeat the final boss",
        storyAndWorldSetting: "An RPG game",
        scopeAndMilestones: "10 levels"
      };
    
    // Roguelike - top-down or isometric, singleplayer, permadeath, randomly generated levels.
    case "Roguelike":
      return {
        ...createEmptyDesign(),
        perspective: "top-down or isometric",
        multiplayerModel: "Singleplayer",
        levels: [{ name: "Level 1", areas: [{ name: "Area 1", subareas: [] }] }],
        entities: [
          {
            id: "player",
            name: "Player",
            description: "The main character",
            visualHints: [],
            animations: [],
            soundEffects: [],
            mechanics: { HP: 100 }
          }
        ],
        globalSystems: ["permadeath"],
        progressionAndEconomy: "Randomly generated levels",
        winLoseAndSaveRules: "Die and restart",
        storyAndWorldSetting: "A roguelike game",
        scopeAndMilestones: "Procedurally generated levels"
      };
    
    // Survival crafting - top-down, singleplayer, crafting, hunger, warmth.
    case "Survival crafting":
      return {
        ...createEmptyDesign(),
        perspective: "top-down",
        multiplayerModel: "Singleplayer",
        levels: [{ name: "World", areas: [{ name: "Area 1", subareas: [] }] }],
        entities: [
          {
            id: "player",
            name: "Player",
            description: "The main character",
            visualHints: [],
            animations: [],
            soundEffects: [],
            mechanics: { hunger: 100, warmth: 100 }
          }
        ],
        globalSystems: ["crafting", "hunger", "warmth"],
        progressionAndEconomy: "Craft items to survive",
        winLoseAndSaveRules: "Starve or freeze",
        storyAndWorldSetting: "A survival crafting game",
        scopeAndMilestones: "Open world"
      };
    
    // Puzzle - top-down, singleplayer, solve puzzles.
    case "Puzzle":
      return {
        ...createEmptyDesign(),
        perspective: "top-down",
        multiplayerModel: "Singleplayer",
        levels: [{ name: "Level 1", areas: [{ name: "Area 1", subareas: [] }] }],
        entities: [
          {
            id: "player",
            name: "Player",
            description: "The main character",
            visualHints: [],
            animations: [],
            soundEffects: [],
            mechanics: {}
          }
        ],
        globalSystems: [],
        progressionAndEconomy: "Solve puzzles",
        winLoseAndSaveRules: "Complete all puzzles",
        storyAndWorldSetting: "A puzzle game",
        scopeAndMilestones: "10 levels"
      };
    
    // Infinite runner - side-on or behind-the-character, singleplayer, score, progression.
    case "Infinite runner":
      return {
        ...createEmptyDesign(),
        perspective: "side-on or behind-the-character",
        multiplayerModel: "Singleplayer",
        levels: [{ name: "Track", areas: [{ name: "Area 1", subareas: [] }] }],
        entities: [
          {
            id: "player",
            name: "Player",
            description: "The main character",
            visualHints: [],
            animations: [],
            soundEffects: [],
            mechanics: { score: 0, progression: 0 }
          },
          {
            id: "obstacle",
            name: "Obstacle",
            description: "An obstacle to avoid",
            visualHints: [],
            animations: [],
            soundEffects: [],
            mechanics: {}
          },
          {
            id: "collectible",
            name: "Collectible",
            description: "A collectible item",
            visualHints: [],
            animations: [],
            soundEffects: [],
            mechanics: {}
          },
          {
            id: "power-up",
            name: "Power-up",
            description: "A power-up item",
            visualHints: [],
            animations: [],
            soundEffects: [],
            mechanics: {}
          }
        ],
        globalSystems: ["score", "progression"],
        progressionAndEconomy: "Collect power-ups, avoid obstacles",
        winLoseAndSaveRules: "Avoid all obstacles",
        storyAndWorldSetting: "An infinite runner game",
        scopeAndMilestones: "Endless track"
      };
    
    // Narrative adventure - top-down, singleplayer, explore and interact.
    case "Narrative adventure":
      return {
        ...createEmptyDesign(),
        perspective: "top-down",
        multiplayerModel: "Singleplayer",
        levels: [{ name: "Level 1", areas: [{ name: "Area 1", subareas: [] }] }],
        entities: [
          {
            id: "player",
            name: "Player",
            description: "The main character",
            visualHints: [],
            animations: [],
            soundEffects: [],
            mechanics: {}
          }
        ],
        globalSystems: [],
        progressionAndEconomy: "Explore and interact",
        winLoseAndSaveRules: "Complete the story",
        storyAndWorldSetting: "A narrative adventure game",
        scopeAndMilestones: "Branching structure"
      };
    
    // Top-down shooter - top-down, session-based multiplayer, HP.
    case "Top-down shooter":
      return {
        ...createEmptyDesign(),
        perspective: "top-down",
        multiplayerModel: "Session-based multiplayer",
        levels: [{ name: "Level 1", areas: [{ name: "Area 1", subareas: [] }] }],
        entities: [
          {
            id: "player",
            name: "Player",
            description: "The main character",
            visualHints: [],
            animations: [],
            soundEffects: [],
            mechanics: { HP: 100 }
          }
        ],
        globalSystems: ["HP"],
        progressionAndEconomy: "Kill enemies, collect items",
        winLoseAndSaveRules: "Defeat all enemies",
        storyAndWorldSetting: "A top-down shooter game",
        scopeAndMilestones: "10 levels"
      };
    
    // Strategy - top-down or isometric, session-based multiplayer, HP.
    case "Strategy":
      return {
        ...createEmptyDesign(),
        perspective: "top-down or isometric",
        multiplayerModel: "Session-based multiplayer",
        levels: [{ name: "Level 1", areas: [{ name: "Area 1", subareas: [] }] }],
        entities: [
          {
            id: "player",
            name: "Player",
            description: "The main character",
            visualHints: [],
            animations: [],
            soundEffects: [],
            mechanics: { HP: 100 }
          }
        ],
        globalSystems: ["HP"],
        progressionAndEconomy: "Build units, manage resources",
        winLoseAndSaveRules: "Defeat the enemy",
        storyAndWorldSetting: "A strategy game",
        scopeAndMilestones: "10 levels"
      };
    
    // Idle or clicker - top-down, singleplayer, score.
    case "Idle or clicker":
      return {
        ...createEmptyDesign(),
        perspective: "top-down",
        multiplayerModel: "Singleplayer",
        levels: [{ name: "Level 1", areas: [{ name: "Area 1", subareas: [] }] }],
        entities: [
          {
            id: "player",
            name: "Player",
            description: "The main character",
            visualHints: [],
            animations: [],
            soundEffects: [],
            mechanics: { score: 0 }
          }
        ],
        globalSystems: ["score"],
        progressionAndEconomy: "Click to progress",
        winLoseAndSaveRules: "Reach a high score",
        storyAndWorldSetting: "An idle or clicker game",
        scopeAndMilestones: "High score"
      };
    
    // Multiplayer arena - top-down, session-based multiplayer, HP.
    case "Multiplayer arena":
      return {
        ...createEmptyDesign(),
        perspective: "top-down",
        multiplayerModel: "Session-based multiplayer",
        levels: [{ name: "Arena", areas: [{ name: "Area 1", subareas: [] }] }],
        entities: [
          {
            id: "player",
            name: "Player",
            description: "The main character",
            visualHints: [],
            animations: [],
            soundEffects: [],
            mechanics: { HP: 100 }
          }
        ],
        globalSystems: ["HP"],
        progressionAndEconomy: "Fight opponents, collect items",
        winLoseAndSaveRules: "Win the match",
        storyAndWorldSetting: "A multiplayer arena game",
        scopeAndMilestones: "Matches"
      };
    
    // MMO - top-down or isometric, MMO with a server, HP.
    case "MMO":
      return {
        ...createEmptyDesign(),
        perspective: "top-down or isometric",
        multiplayerModel: "MMO with a server",
        levels: [{ name: "World", areas: [{ name: "Area 1", subareas: [] }] }],
        entities: [
          {
            id: "player",
            name: "Player",
            description: "The main character",
            visualHints: [],
            animations: [],
            soundEffects: [],
            mechanics: { HP: 100 }
          }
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
