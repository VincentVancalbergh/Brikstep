/**
 * The text side of GDD Import: the instruction sent to the AI model, and reading its answer back.
 * Kept apart from the VS Code code in workflows/importDocument.ts so it can be tested and tried
 * without VS Code.
 */

import { changeId, createEmptyDesign, DesignDocument, removeEvent, removeQuest, slug } from '../model/designDocument';
import { removeItem, renameId, uniqueId } from '../model/tree';
import { parseGdd, serializeGdd } from './markdown';
import { SIMPLE_FIELDS, getField, setField } from '../model/fields';
import { AiError, GddParseError } from '../errors';

/** The heading of the section where lines that did not fit the format are kept. */
export const IMPORT_NOTES_HEADING = 'Import notes';

/** The result of reading an answer: the design, and how many lines had to be moved to "Import notes". */
export interface ImportAnswer {
  design: DesignDocument;
  movedLines: number;
}

/**
 * Turns the model's answer into a design document.
 *
 * Smaller models often get a detail of the format wrong (an extra property, text where a list
 * belongs). Instead of throwing the whole answer away, each line the parser complains about is
 * taken out and kept in a final "## Import notes" section, and the rest is read again. So no
 * information is lost, and the user can move those lines to the right place by hand.
 * Throws a friendly AiError only when the answer cannot be read even then.
 */
export function readImportAnswer(answer: string, where: string): ImportAnswer {
  // Models often wrap their answer in a ``` code block; take what is inside.
  const fenced = /```(?:markdown|md)?\s*\n([\s\S]*?)\n```/.exec(answer);
  const lines = (fenced ? fenced[1] : answer).trim().split('\n');
  // A model that found no game name sometimes leaves the title out; the document needs one. Only
  // when the answer has sections, though: an answer without any is not a design document at all.
  if (!/^#(\s|$)/.test(lines[0] ?? '') && lines.some(l => /^## \S/.test(l))) { lines.unshift(`# ${TEMPLATE_NAME}`); }
  const moved: { text: string; from: string }[] = [];
  // Each round removes one line, so this always ends; the limit only guards against surprises.
  for (let round = 0; round < 500; round++) {
    const text = withImportNotes(lines, moved);
    try {
      return { design: clean(parseGdd(text)), movedLines: moved.length };
    } catch (error) {
      const line = error instanceof GddParseError ? error.line : undefined;
      // Only lines of the answer itself can be moved (not the title, and not the notes added here).
      if (!line || line < 2 || line > lines.length) {
        const reason = error instanceof GddParseError ? error.message : String(error);
        throw new AiError(`The model's answer is not a valid design document (${reason}).`, `The model's answer for ${where} was:\n${lines.join('\n')}`);
      }
      const from = placeOf(lines, line - 1);
      const [removed] = lines.splice(line - 1, 1);
      if (removed.trim() && !isPlaceholder(removed.replace(/^[\s\-*#]+/, ''))) { moved.push({ text: removed, from }); }
    }
  }
  throw new AiError("The model's answer is not a valid design document.", `The model's answer for ${where} was:\n${lines.join('\n')}`);
}

/** Where a line of the answer is, from the headings above it: "Entities / The Warden / Mechanics". */
function placeOf(lines: string[], index: number): string {
  const path: string[] = [];
  let level = 7;
  for (let i = index - 1; i >= 0 && level > 2; i--) {
    const m = /^(#{2,6})\s+(.*?)\s*$/.exec(lines[i]);
    if (m && m[1].length < level) {
      level = m[1].length;
      path.unshift(m[2]);
    }
  }
  return path.join(' / ');
}

/**
 * The answer's lines plus, when needed, a final section holding the lines that were taken out,
 * grouped under where they came from, so the user can see where each belongs.
 */
function withImportNotes(lines: string[], moved: { text: string; from: string }[]): string {
  if (moved.length === 0) { return lines.join('\n'); }
  const kept: string[] = [];
  let lastFrom: string | undefined;
  for (const { text, from } of moved) {
    if (from !== lastFrom) {
      if (kept.length > 0) { kept.push(''); }
      kept.push(`**From ${from || 'the start of the answer'}:**`, '');
      lastFrom = from;
    }
    // Headings become bold text, so they stay inside this section instead of starting new ones.
    kept.push(text.replace(/^\s*#+\s*(.*)$/, '**$1**'));
  }
  return [...lines, '', `## ${IMPORT_NOTES_HEADING}`, '', ...kept].join('\n');
}

/** Removes what the model copied from the template: placeholders and the example items of each tree. */
function clean(design: DesignDocument): DesignDocument {
  if (design.name === TEMPLATE_NAME || isPlaceholder(design.name)) { design.name = ''; }
  for (const field of SIMPLE_FIELDS) {
    const value = getField(design, field.key);
    setField(design, field.key, Array.isArray(value) ? value.filter(v => !isPlaceholder(v)) : isPlaceholder(value) ? '' : value);
  }
  const real = (name: string) => !/^example (level|area|entity|menu|button|event|questchain|quest)$/i.test(name.trim()) && !isPlaceholder(name);
  for (const element of design.ui.filter(u => !real(u.name))) { removeItem(design.ui, element.id); }
  for (const element of design.ui) {
    if (element.kind !== undefined && isPlaceholder(element.kind)) { delete element.kind; }
    if (element.description !== undefined && isPlaceholder(element.description)) { delete element.description; }
    if (element.visualHints) {
      element.visualHints = element.visualHints.filter(v => !isPlaceholder(v));
      if (element.visualHints.length === 0) { delete element.visualHints; }
    }
  }
  const removedLevels = design.levels.filter(l => !real(l.name));
  for (const level of removedLevels) { removeItem(design.levels, level.id); }
  for (const level of design.levels) {
    if (level.music !== undefined && isPlaceholder(level.music)) { delete level.music; }
    if (level.kind !== undefined && isPlaceholder(level.kind)) { delete level.kind; }
    if (level.description !== undefined && isPlaceholder(level.description)) { delete level.description; }
  }

  const removed = new Set(design.entities.filter(e => !real(e.name)).map(e => e.id));
  design.entities = design.entities.filter(e => !removed.has(e.id));
  for (const e of design.entities) {
    if (e.parentId && removed.has(e.parentId)) { delete e.parentId; }
    if (isPlaceholder(e.description)) { e.description = ''; }
    e.visualHints = e.visualHints.filter(v => !isPlaceholder(v));
    e.animations = e.animations.filter(v => !isPlaceholder(v));
    e.soundEffects = e.soundEffects.filter(v => !isPlaceholder(v));
    for (const [key, value] of Object.entries(e.mechanics)) {
      if (isPlaceholder(key) || isPlaceholder(String(value))) { delete e.mechanics[key]; }
    }
  }

  for (const event of design.events.filter(e => !real(e.name))) { removeEvent(design, event.id); }
  for (const event of design.events) {
    if (event.trigger !== undefined && isPlaceholder(event.trigger)) { delete event.trigger; }
  }
  for (const quest of design.quests.filter(q => q.parentId && !real(q.name))) { removeQuest(design, quest.id); }
  for (const chain of design.quests.filter(q => !q.parentId && !real(q.name))) {
    // Real quests put under the example questchain are kept, and so is the questchain that holds them.
    if (design.quests.some(q => q.parentId === chain.id)) { chain.name = 'Unnamed questchain'; } else { removeQuest(design, chain.id); }
  }

  // IDs the model wrote as long as a sentence become their first few words ("health-bar-the-...").
  for (const items of [design.ui, design.levels, design.entities] as { id: string; name: string; parentId?: string }[][]) {
    for (const item of [...items]) {
      if (item.id.length > 40) { renameId(items, item.id, uniqueId(items.filter(i => i !== item), slug(item.id))); }
    }
  }

  for (const tree of ['events', 'quests'] as const) {
    for (const item of [...design[tree]]) {
      // changeId also makes the quests follow an event's new ID.
      if (item.id.length > 40) { changeId(design, tree, item.id, uniqueId(design[tree].filter(i => i !== item), slug(item.id))); }
    }
  }

  // Extra sections: drop placeholder lines, and sections left with only their heading.
  const sections = (design.extraSections ?? [])
    .map(section => section.split('\n').filter(line => !isPlaceholder(line.replace(/^[\s\-*]+/, ''))).join('\n').trim())
    .filter(section => section.split('\n').slice(1).some(line => line.trim() !== ''));
  if (sections.length > 0) { design.extraSections = sections; } else { delete design.extraSections; }
  return design;
}

/** The instruction for the model: the exact format (shown as an almost empty template) and the notes. */
export function buildImportPrompt(source: string, file: string, index: number, count: number): string {
  return [
    'Convert the game design notes below into a design document in EXACTLY the Markdown format of the template.',
    'Rules:',
    '- Use the same headings, in the same order, spelled exactly the same. Keep every "## " section, even if it stays empty.',
    '- Replace every <placeholder> with what the notes say. Leave a section empty when the notes say nothing about it. Never invent content, and do not copy the template\'s example menu, button, level, area, entity, event, questchain and quest.',
    count > 1
      ? `- These notes are part ${index} of ${count} of the file "${file}"; the other parts are converted separately, so most sections will stay empty.`
      : `- These notes come from the file "${file}"; other files may be converted separately, so leaving sections empty is normal.`,
    '- Lists are "- item" bullets. Each entity is a "### " heading under "## Entities", followed by "- **ID:** short-id", optionally "- **Parent:** parent-id", and its "#### " sub-headings.',
    '- Levels, and the places inside them (areas, regions, rooms...), are all "### " headings under "## Levels", each with "- **ID:** short-id". A place inside another one gets "- **Parent:** parent-id". Optional properties: "- **Kind:** ..." (such as City or Room) and "- **Music:** ...". Optional sub-headings: "#### Description" and "#### Properties" ("- name: value" bullets). Only add places the notes name.',
    '- The UI works the same way: every menu, screen, HUD part, button or panel is a "### " heading under "## UI" with "- **ID:** short-id", optionally "- **Parent:** parent-id" (a button inside its menu) and "- **Kind:** ..." (such as Menu, HUD element or Button). Optional sub-headings: "#### Description", "#### Visual hints" ("- item" bullets) and "#### Properties" ("- name: value" bullets). Only add UI the notes name.',
    '- Events are things that happen in the game: "### " headings under "## Events", each with "- **ID:** short-id" and "- **Trigger:** ..." (such as "Entity dies: Wolf king" or "Area discovered: Old mine"). Only add events the notes name or that a quest in the notes needs.',
    '- Under "## Questchains", a questchain is a "### " heading with only "- **ID:** short-id". Each of its quests is also a "### " heading, after it, with "- **ID:** short-id" and always "- **Parent:** questchain-id". Optional properties of a quest: "- **Available on:** event-id", "- **Presented by:** ..." and "- **Ends on:** event-id". Optional sub-headings: "#### Start text", "#### Progression text", "#### Objectives" ("- item" bullets), "#### Completion text", "#### Event effects" ("- event-id: what happens" bullets) and "#### Rewards" ("- name: value" bullets). A quest that is not in a chain gets a questchain of its own.',
    '- "#### Mechanics" and "#### Properties" hold only "- name: value" bullets. Write everything else about how an entity or place works (rules, phases, tables) in its "#### Description".',
    '- If the notes do not name the game, keep the title line as "# Game name from the notes".',
    '- Information that fits no heading goes into a final "## Notes" section.',
    '- Reply with the Markdown document only.',
    '',
    '=== TEMPLATE ===',
    template(),
    '=== NOTES TO CONVERT ===',
    source,
  ].join('\n');
}

/** The placeholder title in the template; an answer that keeps it has no game name. */
const TEMPLATE_NAME = 'Game name from the notes';

/** An almost empty design document with example UI elements, levels and an entity, so the model sees every heading. */
function template(): string {
  const design = createEmptyDesign();
  design.name = TEMPLATE_NAME;
  // Every field shows a placeholder, so the model sees that it may fill it in.
  for (const field of SIMPLE_FIELDS) {
    const hint = `<${field.label}, if the notes mention it>`;
    setField(design, field.key, field.kind === 'list' ? [hint] : hint);
  }
  design.ui = [
    { id: 'example-menu', name: 'Example menu', kind: 'Menu', description: 'What the menu is for.' },
    { id: 'example-button', name: 'Example button', parentId: 'example-menu', kind: 'Button', visualHints: ['How it looks'], properties: { Action: 'what it does' } },
  ];
  design.levels = [
    { id: 'example-level', name: 'Example level', kind: 'Level', music: 'Music description' },
    { id: 'example-area', name: 'Example area', parentId: 'example-level', kind: 'Area', description: 'What the area is like.', properties: { Climate: 'cold' } },
  ];
  design.entities = [{
    id: 'example-entity', name: 'Example entity', description: 'What the entity is and does.',
    visualHints: ['How it looks'], animations: ['walk'], soundEffects: ['footsteps'], mechanics: { HP: 10 },
  }];
  design.events = [{ id: 'example-event', name: 'Example event', trigger: 'Entity dies: Example entity' }];
  design.quests = [
    { id: 'example-questchain', name: 'Example questchain' },
    { id: 'example-quest', name: 'Example quest', parentId: 'example-questchain', presentedBy: 'Popped up', endsOn: 'example-event',
      startText: 'What the player reads at the start.', objectives: ['What to do'], eventEffects: ['example-event: play a sound'], rewards: { XP: 10 } },
  ];
  return serializeGdd(design);
}

/** True for a template placeholder like "<Tone, if the notes mention it>". */
function isPlaceholder(text: string): boolean {
  return /^<.*>$/.test(text.trim());
}
