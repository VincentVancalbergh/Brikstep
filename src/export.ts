/**
 * This file contains the function to export a design document as a Markdown string.
 * The exported Markdown follows the structure defined in the README's Game design section.
 */

import { DesignDocument, Level, Area, Entity } from './model/designDocument';

/**
 * Exports a design document as a Markdown string.
 * @param doc - The design document to export.
 * @returns A Markdown string representing the design document.
 */
export function exportMarkdown(doc: DesignDocument): string {
  const lines: string[] = [
    `# ${doc.name || 'Untitled game'}`,
    '',
    '## Pitch and core loop',
    `- Pitch: ${doc.pitch || '_Not set yet._'}`,
    `- Core Loop: ${doc.coreLoop || '_Not set yet._'}`,
    '',
    '## Design pillars',
    ...renderList(doc.designPillars),
    '',
    '## Genre, audience and tone',
    `- Genre: ${doc.genre || '_Not set yet._'}`,
    `- Audience: ${doc.audience || '_Not set yet._'}`,
    `- Tone: ${doc.tone || '_Not set yet._'}`,
    '',
    '## Perspective and camera',
    `- Perspective: ${doc.perspective || '_Not set yet._'}`,
    '',
    '## Controls and input',
    `- Controls: ${doc.controls || '_Not set yet._'}`,
    '',
    '## Engine',
    `- Engine: ${doc.engine || '_Not set yet._'}`,
    '',
    '## Multiplayer model',
    `- Multiplayer Model: ${doc.multiplayerModel || '_Not set yet._'}`,
    '',
    '## Levels',
    ...renderLevels(doc.levels),
    '',
    '## Entities',
    ...renderEntityTree(doc.entities),
    '',
    '## Global systems',
    ...renderList(doc.globalSystems),
    '',
    '## Progression and economy',
    `- Progression and Economy: ${doc.progressionAndEconomy || '_Not set yet._'}`,
    '',
    '## Win, lose and save rules',
    `- Win, Lose and Save Rules: ${doc.winLoseAndSaveRules || '_Not set yet._'}`,
    '',
    '## Story and world setting',
    `- Story and World Setting: ${doc.storyAndWorldSetting || '_Not set yet._'}`,
    '',
    '## Scope and milestones',
    `- Scope and Milestones: ${doc.scopeAndMilestones || '_Not set yet._'}`,
  ];

  return lines.join('\n').trim() + '\n';
}

/**
 * Renders a list of items as Markdown bullet points.
 * @param items - The items to render.
 * @returns A Markdown string with bullet points or '_Not set yet._' if the list is empty.
 */
function renderList(items: string[]): string[] {
  return items.length > 0 ? items.map(item => `- ${item}`) : ['_Not set yet._'];
}

/**
 * Renders the levels and their areas and subareas recursively.
 * @param levels - The levels to render.
 * @returns A Markdown string representing the levels.
 */
function renderLevels(levels: Level[]): string[] {
  return levels.flatMap(level => [
    `- **${level.name}** (music: ${level.music ?? 'none'})`,
    ...renderAreas(level.areas, 1),
  ]);
}

/**
 * Renders the areas and their subareas recursively.
 * @param areas - The areas to render.
 * @param depth - The current indentation level.
 * @returns A Markdown string representing the areas.
 */
function renderAreas(areas: Area[], depth = 1): string[] {
  const indent = '  '.repeat(depth);
  return areas.flatMap(area => [
    `${indent}- Area: ${area.name} (music: ${area.music ?? 'inherits level music'})`,
    ...renderAreas(area.subareas, depth + 1),
  ]);
}

/**
 * Renders the entity tree recursively.
 * @param entities - The entities to render.
 * @param parentId - The ID of the parent entity, optional for top-level entities.
 * @param depth - The current indentation level.
 * @returns A Markdown string representing the entity tree as nested bullet points.
 */
function renderEntityTree(entities: Entity[], parentId?: string, depth = 0): string[] {
  const indent = '  '.repeat(depth);
  return entities
    .filter(entity => entity.parentId === parentId)
    .flatMap(entity => [
      `${indent}- **${entity.name}**`,
      `${indent}  - Description: ${entity.description || '_Not set yet._'}`,
      `${indent}  - Visual Hints: ${entity.visualHints.join(', ') || '_Not set yet._'}`,
      `${indent}  - Animations: ${entity.animations.join(', ') || '_Not set yet._'}`,
      `${indent}  - Sound Effects: ${entity.soundEffects.join(', ') || '_Not set yet._'}`,
      `${indent}  - Mechanics: ${Object.entries(entity.mechanics).map(([key, value]) => `${key}: ${value}`).join(', ') || '_Not set yet._'}`,
      ...renderEntityTree(entities, entity.id, depth + 1),
    ]);
}
