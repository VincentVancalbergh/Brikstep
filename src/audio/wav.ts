/** Preparing generated sounds for a game: cutting off silence and writing WAV files. */

import type { Pcm } from './flac';

/** Sound below this part of the loudest possible value counts as silence (about -54 dB). */
const SILENCE = 0.002;
/** Seconds kept before the first and after the last sound, so nothing audible is cut. */
const KEEP_BEFORE = 0.005;
const KEEP_AFTER = 0.05;

/**
 * Cuts off the silence at the start and the end. In a game a sound must start the moment something
 * happens, and models leave a silence after short sounds. A sound that is silent all the way
 * through is returned unchanged.
 */
export function trimSilence(sound: Pcm): Pcm {
  const limit = SILENCE * 2 ** (sound.bits - 1);
  const length = sound.channels[0].length;
  const audible = (i: number) => sound.channels.some(c => Math.abs(c[i]) > limit);
  let first = 0;
  while (first < length && !audible(first)) { first++; }
  if (first === length) { return sound; }
  let last = length - 1;
  while (!audible(last)) { last--; }

  const start = Math.max(0, first - Math.round(KEEP_BEFORE * sound.sampleRate));
  const end = Math.min(length, last + 1 + Math.round(KEEP_AFTER * sound.sampleRate));
  const channels = sound.channels.map(c => c.slice(start, end));
  // Fade out over the kept end, so cutting there cannot be heard as a click.
  if (end < length) {
    const fade = end - (last + 1);
    for (const c of channels) {
      for (let i = 0; i < fade; i++) { c[c.length - 1 - i] = Math.round(c[c.length - 1 - i] * (i / fade)); }
    }
  }
  return { ...sound, channels };
}

/** Leaves out the last `seconds` of a sound (never all of it). */
export function cutEnd(sound: Pcm, seconds: number): Pcm {
  const length = sound.channels[0].length;
  const keep = Math.max(1, length - Math.round(seconds * sound.sampleRate));
  return { ...sound, channels: sound.channels.map(c => c.slice(0, keep)) };
}

/** The length of a sound in seconds. */
export function secondsOf(sound: Pcm): number {
  return sound.channels[0].length / sound.sampleRate;
}

/** Writes a sound as a WAV file with 16 bits per sample, which every game engine reads. */
export function encodeWav(sound: Pcm): Uint8Array {
  const { channels, sampleRate } = sound;
  const frame = channels.length * 2;             // bytes for one moment in time
  const dataSize = channels[0].length * frame;
  const file = new DataView(new ArrayBuffer(44 + dataSize));
  const text = (at: number, letters: string) => [...letters].forEach((l, i) => file.setUint8(at + i, l.charCodeAt(0)));
  text(0, 'RIFF'); file.setUint32(4, 36 + dataSize, true); text(8, 'WAVE');
  text(12, 'fmt '); file.setUint32(16, 16, true);
  file.setUint16(20, 1, true);                   // 1: plain samples, not compressed
  file.setUint16(22, channels.length, true);
  file.setUint32(24, sampleRate, true);
  file.setUint32(28, sampleRate * frame, true);
  file.setUint16(32, frame, true);
  file.setUint16(34, 16, true);
  text(36, 'data'); file.setUint32(40, dataSize, true);

  const scale = 2 ** (16 - sound.bits);
  let at = 44;
  for (let i = 0; i < channels[0].length; i++) {
    for (const c of channels) {
      file.setInt16(at, Math.max(-32768, Math.min(32767, Math.round(c[i] * scale))), true);
      at += 2;
    }
  }
  return new Uint8Array(file.buffer);
}
