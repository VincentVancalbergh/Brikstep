/**
 * Tests for the Sound Effects workflow: its logic (src/pipeline/soundEffects.ts), how sounds are
 * stored in the design document, its ComfyUI workflow, and the audio files (src/audio).
 */

import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { Entity, changeId, createEmptyDesign } from '../model/designDocument';
import {
  addSound, addSoundEffect, buildSoundRequest, checkSeconds, chooseSound, readSoundReply, setSoundPrompt, setSoundSeconds, soundPath, soundRows,
} from '../pipeline/soundEffects';
import { buildSoundWorkflow, starterWorkflow } from '../ai/comfyui';
import { fillWorkflow, findInputs } from '../ai/customWorkflow';
import { Pcm, decodeFlac } from '../audio/flac';
import { cutEnd, encodeWav, secondsOf, trimSilence } from '../audio/wav';
import { parseGdd, serializeGdd } from '../gdd/markdown';

function bat(changes: Partial<Entity> = {}): Entity {
  return { id: 'bat', name: 'Bat', description: 'A cave bat', visualHints: [], animations: [], soundEffects: ['flap', 'screech'], mechanics: {}, ...changes };
}

describe('sound effects of an entity', () => {
  it('lists the names, and keeps generated sounds whose name left the list', () => {
    const e = bat();
    addSound(e, 'Flap', 'a.wav');
    addSound(e, 'flap', 'b.wav');
    e.soundEffects = ['screech', ' Screech '];
    assert.deepEqual(soundRows(e).map(r => [r.name, r.listed, r.stored?.files.length]), [['screech', true, undefined], ['Flap', false, 2]]);
  });

  it('chooses the first sound, and lets the user choose another or none', () => {
    const e = bat();
    addSound(e, 'flap', 'a.wav');
    addSound(e, 'flap', 'b.wav');
    const chosen = () => e.sounds![0].files.map(f => f.chosen);
    assert.deepEqual(chosen(), [true, false]);
    chooseSound(e, 'flap', 'b.wav', true);
    assert.deepEqual(chosen(), [false, true]);
    chooseSound(e, 'flap', 'b.wav', false);
    assert.deepEqual(chosen(), [false, false]);
    assert.throws(() => chooseSound(e, 'flap', 'gone.wav', true), RangeError);
  });

  it('cleans up what the user types, and forgets a sound effect with nothing in it', () => {
    const e = bat();
    setSoundPrompt(e, 'flap', ' soft\n wings ');
    assert.equal(e.sounds?.[0].prompt, 'soft wings');
    setSoundPrompt(e, 'flap', '  ');
    assert.equal(e.sounds, undefined);
    addSoundEffect(e, ' FLAP ');
    addSoundEffect(e, 'wing  hit');
    assert.deepEqual(e.soundEffects, ['flap', 'screech', 'wing hit']);
    assert.deepEqual([checkSeconds(NaN), checkSeconds(0), checkSeconds(500), checkSeconds(2.34)], [3, 1, 60, 2.3]);
    assert.equal(soundPath('bat', 'Wing hit!', 1, 2, '.wav'), 'assets/bat/sound-wing-hit-1-2.wav');
  });
});

describe('the text model', () => {
  it('gets the entity, what is around it and the name of the sound', () => {
    const doc = createEmptyDesign();
    doc.entities = [bat({ id: 'enemies', name: 'Enemies' }), bat({ parentId: 'enemies' })];
    const request = buildSoundRequest(doc.entities[1], 'flap', doc);
    assert.match(request, /Entity: Bat\nDescription: A cave bat\nIt is a kind of, or part of: Enemies\nSound effect: flap/);
  });

  it('may answer in slightly different ways, but not with nothing', () => {
    const expected = { prompt: 'Leathery wings flapping', seconds: 2 };
    assert.deepEqual(readSoundReply('Prompt: Leathery wings flapping\nSeconds: 2'), expected);
    assert.deepEqual(readSoundReply('**Prompt:** "Leathery wings flapping"\n**Seconds:** 2 seconds'), expected);
    assert.deepEqual(readSoundReply('Leathery wings flapping'), { ...expected, seconds: 3 });
    assert.throws(() => readSoundReply('Seconds: 2'), /usable prompt/);
  });
});

describe('generated sounds in the design document', () => {
  const design = () => {
    const doc = createEmptyDesign();
    const e = bat();
    setSoundPrompt(e, 'flap', 'soft wings [close]');
    setSoundSeconds(e, 'flap', 1.5);
    addSound(e, 'flap', 'assets/bat/a.wav');
    addSound(e, 'flap', 'assets/bat/b c.wav');
    doc.entities = [e];
    return doc;
  };

  it('are read back as they were written', () => {
    const doc = design();
    const text = serializeGdd(doc);
    assert.match(text, /#### Generated sounds\n\n##### flap\n\n- \*\*Prompt:\*\* soft wings \[close\]\n- \*\*Seconds:\*\* 1\.5\n\n- \[x\] \[Sound 1\]\(assets\/bat\/a\.wav\)\n- \[ \] \[Sound 2\]\(<assets\/bat\/b c\.wav>\)/);
    assert.deepEqual(parseGdd(text).entities[0].sounds, doc.entities[0].sounds);
  });

  it('are refused with an explanation when they are wrong', () => {
    const text = serializeGdd(design());
    assert.throws(() => parseGdd(text.replace('1.5', 'short')), /Seconds must be a number/);
    assert.throws(() => parseGdd(text.replace('- [ ] [Sound 2]', '- [x] [Sound 2]')), /Only one item/);
    assert.throws(() => parseGdd(text.replace('- **Seconds', 'Loose text\n- **Seconds')), /Expected a property/);
  });

  it('follow the entity when its ID changes', () => {
    const doc = design();
    changeId(doc, 'entities', 'bat', 'cave-bat');
    assert.deepEqual(doc.entities[0].sounds![0].files.map(f => f.value), ['assets/cave-bat/a.wav', 'assets/cave-bat/b c.wav']);
  });
});

describe('the sound workflow', () => {
  it('asks for a little more than the wanted length, because the model stops early', () => {
    const graph = buildSoundWorkflow('a hit', 2, 1) as Record<string, { inputs: Record<string, unknown> }>;
    assert.equal(graph['5'].inputs.seconds, 3);
  });

  it('gives a custom workflow the prompt and the length', () => {
    const start = starterWorkflow('generate_sound', 'm');
    assert.deepEqual([...findInputs(start)].sort(), ['prompt', 'seconds']);
    const filled = fillWorkflow(start, { prompt: 'a hit', seconds: 2.5 }, 9);
    assert.deepEqual([filled['3'].inputs.text, filled['5'].inputs.seconds, filled['6'].inputs.seed], ['a hit', 2.5, 9]);
  });
});

/** A real FLAC file: 700 samples of a fading tone at 8000 per second, louder on the left. */
const TINY_FLAC = [
  'ZkxhQ4AAACICQAJAAACwAAIWAfQC8AAAAry5PvRnosTy/ZQ8GXGqilQh//gkmAArTgAAASKBGaDIsHyARtQluBL45im3wR4HHAnQQ39b4cI+MAAISQhkJwpiGIWSEQJIcJQ5kSVMmEiA',
  'UCUAoUKdKShkMmQmGHQpEJGBZQJkkwKUDkSQSShQIgUKAEEMD8CDAsIhkwMmGGT9CkQykJQhQ4eUCJksJQ4FCIBQoRAghgQEJlIRCFDKQsmRDQIIBZOGTwIIHsKSw5knDJEAuGRDmUCI',
  'UmEQwiEkSSUoEECSUPCIFksMpIRAiByFIRApQ8IgaSIBGYZKSHhTChEAiBZIUMoShQshZmhCISZQKZEChEJlJKARDoTQIhnJQKYQQhEhSQiHhEAiSUoFhCIEEAiFDwiBQiByFM5OU4AA',
  'A2hGmcloS6zNSE4ljjm5jKSgqKzCxgRMH5ggoY+BAAilZGINc1pRKBYURSWTu+mWkiQoLFCYRlNd5GLikSIoWUmoxGTtYjCxRFhMWVLyMRpZUKSFiwmEyMRka0yMJolBMKRZMIxNdWIw',
  'jFIUkUiqWrVS0pIkkokxGEMV5GEZMJiUSxcJlrqpYmVBGFJRVLkyasTKLFkopUqtTEy1ClImCMIwjE0RiMTUVKLCMEyWE0qVLURgmLUJhGJYtK0qUsTJRLFpYmLVKlFJJRMWpLLWqTFr',
  'LRMVIspSyYmLWJiopRMJlKpalRZUlEqLSliGCMRhDBGWUTC0liMTCaWlqWVIssWVFEoG//hkmAF7OU7/Vv+S/8Bf3V/uR/dr/BX+VeYud5tCdz9YsTNeMYJEvniEJKEwTFxSsRiGEyMA',
  'ChmEmTDnTSlChQAlApCIFM0LkQphmURRZJhTCGJliZSUWUWENO/Af64voG+YH5WPmN+h36/+WZVb+qXouI4JTPUADbf2IAMFBISQqrmjIZMtFCREhElKTIyGTWWWFIKCiExVafOTJiYk',
  'SCwoqJlsjk5UTBMJJCYEPTE=',
].join('');

describe('audio files', () => {
  it('unpacks FLAC to the exact samples', () => {
    const sound = decodeFlac(Buffer.from(TINY_FLAC, 'base64'));
    assert.deepEqual([sound.sampleRate, sound.bits, sound.channels.length], [8000, 16, 2]);
    const tone = (loudness: number) => Array.from({ length: 700 }, (_, i) => Math.round(Math.sin(2 * Math.PI * 300 * i / 8000) * Math.exp(-i / 8000 * 30) * loudness) + 0);
    assert.deepEqual(sound.channels.map(c => [...c]), [tone(20000), tone(15000)]);
  });

  it('refuses other files and damaged ones', () => {
    assert.throws(() => decodeFlac(Buffer.from('RIFF1234')), /not a FLAC/);
    assert.throws(() => decodeFlac(Buffer.from(TINY_FLAC, 'base64').subarray(0, 200)), /ends too early/);
  });

  const sound = (samples: number[], sampleRate = 1000): Pcm => ({ sampleRate, bits: 16, channels: [Int32Array.from(samples)] });
  const quiet = (n: number) => Array<number>(n).fill(3);

  it('cuts off silence, but keeps a moment around the sound and fades it out', () => {
    const cut = trimSilence(sound([...quiet(300), ...Array<number>(100).fill(9000), ...quiet(400)])).channels[0];
    assert.equal(cut.length, 5 + 100 + 50);
    assert.deepEqual([cut[4], cut[5], cut[104], cut.at(-1)], [3, 9000, 9000, 0]);
    // Sound right up to the edges stays whole, and so does a file with only silence.
    assert.equal(trimSilence(sound([9000, 9000])).channels[0].length, 2);
    assert.equal(trimSilence(sound(quiet(50))).channels[0].length, 50);
  });

  it('leaves out the end', () => {
    assert.equal(secondsOf(cutEnd(sound(quiet(500)), 0.1)), 0.4);
    assert.equal(cutEnd(sound(quiet(50)), 1).channels[0].length, 1);
  });

  it('writes WAV with 16 bits, whatever the sound had', () => {
    const wav = Buffer.from(encodeWav({ sampleRate: 44100, bits: 24, channels: [Int32Array.from([256, -8388608]), Int32Array.from([0, 8388607])] }));
    assert.equal(wav.toString('latin1', 0, 4) + wav.toString('latin1', 8, 16), 'RIFFWAVEfmt ');
    assert.deepEqual([wav.length, wav.readUInt16LE(22), wav.readUInt32LE(24), wav.readUInt32LE(40)], [52, 2, 44100, 8]);
    assert.deepEqual([44, 46, 48, 50].map(at => wav.readInt16LE(at)), [1, 0, -32768, 32767]);
  });
});
