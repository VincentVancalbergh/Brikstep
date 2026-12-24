/**
 * Tests for the concept art pipeline logic (src/pipeline/conceptArt.ts) and the bulk runner
 * (src/pipeline/bulk.ts).
 */

import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import {
  ensureState, addChoice, choose, chosenValue, chooseConceptImage, setCrop,
  notReadyReason, buildPromptRequest, cleanPrompt, addPrompt, chooseOption, promptOf, setPrompt, unchooseOption,
} from '../pipeline/conceptArt';
import { runBulk } from '../pipeline/bulk';
import { createEmptyDesign, Entity } from '../model/designDocument';
import { AiError } from '../errors';
import { parseGdd, serializeGdd } from '../gdd/markdown';

function knight(): Entity {
  return { id: 'knight', name: 'Knight', description: 'A brave knight in armour.', visualHints: ['silver'], animations: [], soundEffects: [], mechanics: {} };
}

describe('concept art choices', () => {
  // Protects the convenience rule that the first generated option is chosen, so a bulk run can continue.
  it('chooses the first option automatically and only that one', () => {
    const list = ensureState(knight()).prompts;
    addChoice(list, 'one');
    addChoice(list, 'two');
    assert.deepEqual(list.map(c => c.chosen), [true, false]);
    choose(list, 1);
    assert.equal(chosenValue(list), 'two');
    assert.throws(() => choose(list, 5), RangeError);
  });

  // Protects the crop: it belongs to one image, so choosing another image clears it.
  it('clears the crop when another concept image is chosen', () => {
    const state = ensureState(knight());
    addChoice(state.conceptImages, 'a.png');
    addChoice(state.conceptImages, 'b.png');
    setCrop(state, { x: 1.4, y: 2.6, width: 100.2, height: 200 });
    assert.deepEqual(state.crop, { x: 1, y: 3, width: 100, height: 200 });
    chooseConceptImage(state, 0);
    assert.ok(state.crop, 'same image keeps the crop');
    chooseConceptImage(state, 1);
    assert.equal(state.crop, undefined);
    assert.throws(() => setCrop(state, { x: 0, y: 0, width: 5, height: 5 }), /too small/);
  });

  // Protects the order of the steps: each step needs the previous one's result.
  it('reports which step an entity is ready for', () => {
    const e = knight();
    assert.equal(notReadyReason(e, 'prompts'), undefined);
    assert.match(notReadyReason(e, 'conceptImages') ?? '', /prompt/);
    addChoice(ensureState(e).prompts, 'a knight');
    assert.equal(notReadyReason(e, 'conceptImages'), undefined);
    addChoice(ensureState(e).conceptImages, 'k.png');
    assert.match(notReadyReason(e, 'tPoses') ?? '', /crop/);
    setCrop(ensureState(e), { x: 0, y: 0, width: 50, height: 50 });
    assert.equal(notReadyReason(e, 'tPoses'), undefined);
    assert.match(notReadyReason({ ...knight(), description: '', visualHints: [] }, 'prompts') ?? '', /description/);
  });
});

describe('the prompt box', () => {
  const options = (e: Entity) => e.conceptArt?.prompts.map(p => `${p.chosen ? 'x' : '-'} ${p.value}`);

  it('takes a typed prompt without generating one', () => {
    const e = knight();
    setPrompt(e, '  ');
    assert.equal(e.conceptArt, undefined);
    setPrompt(e, ' a knight\n on a hill ');
    assert.equal(promptOf(e), 'a knight on a hill');
    assert.equal(notReadyReason(e, 'conceptImages'), undefined);
    addPrompt(e, 'generated');
    assert.deepEqual([promptOf(e), options(e)], ['a knight on a hill', ['- generated']]);
  });

  it('copies the chosen option, and leaves the option alone when the copy is edited', () => {
    const e = knight();
    addPrompt(e, 'one');
    addPrompt(e, 'two');
    assert.equal(promptOf(e), 'one');
    setPrompt(e, 'one, edited');
    assert.deepEqual([promptOf(e), options(e)], ['one, edited', ['x one', '- two']]);
    setPrompt(e, 'one');
    assert.equal(e.conceptArt?.prompt, undefined);
  });

  it('keeps an edited text as an option when another is chosen', () => {
    const e = knight();
    addPrompt(e, 'one');
    addPrompt(e, 'two');
    setPrompt(e, 'mine');
    chooseOption(e, 'prompts', 1);
    assert.deepEqual([promptOf(e), options(e)], ['two', ['- one', 'x two', '- mine']]);
  });

  it('is empty after unselecting or emptying it, but unselecting keeps an edited text', () => {
    const e = knight();
    addPrompt(e, 'one');
    unchooseOption(e, 'prompts', 0);
    assert.equal(promptOf(e), undefined);
    chooseOption(e, 'prompts', 0);
    setPrompt(e, 'mine');
    unchooseOption(e, 'prompts', 0);
    assert.equal(promptOf(e), 'mine');
    setPrompt(e, '');
    assert.equal(promptOf(e), undefined);
  });

  it('is stored in the design document', () => {
    const design = createEmptyDesign();
    const e = knight();
    addPrompt(e, 'one');
    setPrompt(e, 'one, **edited**');
    design.entities = [e];
    const text = serializeGdd(design);
    assert.match(text, /##### Prompts\n\n- \*\*Prompt:\*\* one, \*\*edited\*\*\n\n- \[x\] one\n/);
    assert.deepEqual(parseGdd(text).entities[0].conceptArt, e.conceptArt);
  });
});

describe('prompt generation', () => {
  // Protects what the text model is told: the entity, the game's style, and to reply with the prompt only.
  it('builds a request with the entity and the game style and no empty lines for empty fields', () => {
    const design = createEmptyDesign();
    design.name = 'Slime Kingdom';
    design.genre = 'Platformer';
    const request = buildPromptRequest(knight(), design);
    assert.match(request, /Entity: Knight/);
    assert.match(request, /Description: A brave knight in armour\./);
    assert.match(request, /Genre: Platformer/);
    assert.doesNotMatch(request, /Tone:/);
    assert.match(request, /Reply with the prompt only/);
  });

  // Protects that a 3D part is drawn on its own, a mesh names its parts, and cloth is drawn as one layer.
  it('says when the entity is a 3D part, is made of parts or is cloth', () => {
    const design = createEmptyDesign();
    const whole = { ...knight(), visualType: '3D' as const };
    const cape = { ...knight(), id: 'cape', name: 'Cape', parentId: whole.id, visualType: 'Cloth' as const };
    design.entities = [whole, cape];
    assert.match(buildPromptRequest(whole, design), /made of these parts: Cape/);
    const request = buildPromptRequest(cape, design);
    assert.match(request, /one part of Knight: show only this part/);
    assert.match(request, /one thin layer of fabric/);
    assert.doesNotMatch(request, /made of these parts/);
  });

  // Protects against storing model chatter or a failed reply as a prompt.
  it('cleans replies and rejects unusable ones', () => {
    assert.equal(cleanPrompt('Prompt: "a knight in shining armour, full body"\n'), 'a knight in shining armour, full body');
    assert.equal(cleanPrompt('```\na knight in shining armour\n```'), 'a knight in shining armour');
    assert.throws(() => cleanPrompt('  '), AiError);
  });
});

describe('runBulk', () => {
  // Protects bulk behaviour: failures are collected, the rest still runs, and progress is reported.
  it('keeps going after a failure and reports progress', async () => {
    const progress: number[] = [];
    const result = await runBulk([1, 2, 3], async n => { if (n === 2) { throw new Error('boom'); } },
      { isCancelled: () => false, onProgress: finished => progress.push(finished) });
    assert.deepEqual(result.done, [1, 3]);
    assert.equal(result.failed.length, 1);
    assert.equal(result.failed[0].item, 2);
    assert.deepEqual(progress, [1, 2, 3]);
    assert.equal(result.cancelled, false);
  });

  // Protects cancelling: the run stops before the next item and keeps what was done.
  it('stops when cancelled', async () => {
    let cancel = false;
    const result = await runBulk([1, 2, 3], async n => { if (n === 1) { cancel = true; } },
      { isCancelled: () => cancel, onProgress: () => undefined });
    assert.deepEqual(result.done, [1]);
    assert.equal(result.cancelled, true);
  });
});

describe("entities of type None", () => {
  it("are never ready for a concept art step", () => {
    const entity = { id: "enemies", name: "Enemies", visualType: "None" as const, description: "All enemies", visualHints: ["red"], animations: [], soundEffects: [], mechanics: {} };
    assert.match(notReadyReason(entity, "prompts")!, /type is None/);
  });
});
