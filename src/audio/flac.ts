/**
 * Reads FLAC audio files, the only lossless format ComfyUI saves.
 *
 * Game engines do not all read FLAC (Godot does not, for example), but they all read WAV. So Brikstep
 * unpacks the FLAC here and writes a WAV (see wav.ts). FLAC stores sound as "frames" of a few
 * thousand samples. For each frame it holds a formula that predicts every sample from the ones
 * before it, plus the small differences between the prediction and the real sound. Unpacking is
 * running the formula and adding the differences. The format is described in RFC 9639.
 */

/** Unpacked sound: for each channel (left, right) a list of samples. */
export interface Pcm {
  /** Samples per second, such as 44100. */
  sampleRate: number;
  /** Bits per sample: 16 means values from -32768 to 32767. */
  bits: number;
  channels: Int32Array[];
}

/** Reads numbers of any number of bits from a file, front to back. */
class BitReader {
  /** The position in bits from the start of the file. */
  position = 0;
  constructor(private readonly data: Uint8Array) {}

  /** The next `count` bits (at most 36) as a number from 0 up. */
  read(count: number): number {
    let value = 0;
    while (count > 0) {
      const byte = this.data[this.position >> 3];
      if (byte === undefined) { throw new Error('The FLAC file ends too early.'); }
      const left = 8 - (this.position & 7);   // bits of this byte that were not read yet
      const take = Math.min(left, count);
      // Multiplying instead of shifting: JavaScript's shifts only work up to 32 bits.
      value = value * 2 ** take + ((byte >> (left - take)) & ((1 << take) - 1));
      this.position += take;
      count -= take;
    }
    return value;
  }

  /** The next `count` bits as a number that can be negative. */
  readSigned(count: number): number {
    if (count === 0) { return 0; }
    const value = this.read(count);
    return value >= 2 ** (count - 1) ? value - 2 ** count : value;
  }

  /** Counts the zeros before the next 1, and skips that 1. */
  readZeros(): number {
    let zeros = 0;
    while (this.read(1) === 0) { zeros++; }
    return zeros;
  }

  /** Goes on to the start of the next whole byte. */
  align(): void {
    this.position = Math.ceil(this.position / 8) * 8;
  }

  get atEnd(): boolean {
    return this.position >= this.data.length * 8;
  }
}

/** The prediction formulas with fixed numbers: how much each of the previous samples counts. */
const FIXED_FORMULAS = [[], [1], [2, -1], [3, -3, 1], [4, -6, 4, -1]];

/** Unpacks a FLAC file. @throws Error when it is not FLAC or is damaged. */
export function decodeFlac(data: Uint8Array): Pcm {
  const reader = new BitReader(data);
  if (reader.read(32) !== 0x664c6143) { throw new Error('This is not a FLAC file.'); }   // the letters "fLaC"

  let sampleRate = 0, channelCount = 0, bits = 0;
  // First come blocks with information. Only the "stream info" (kind 0) is needed.
  for (let last = false; !last;) {
    last = reader.read(1) === 1;
    const kind = reader.read(7);
    const end = reader.read(24) * 8 + reader.position;
    if (kind === 0) {
      reader.position += 80;   // the smallest and largest block and frame sizes
      sampleRate = reader.read(20);
      channelCount = reader.read(3) + 1;
      bits = reader.read(5) + 1;
    }
    reader.position = end;
  }
  if (!sampleRate) { throw new Error('The FLAC file has no stream information.'); }

  const blocks: Float64Array[][] = [];
  while (!reader.atEnd) { blocks.push(readFrame(reader, channelCount, bits)); }

  const length = blocks.reduce((sum, block) => sum + block[0].length, 0);
  const channels = Array.from({ length: channelCount }, () => new Int32Array(length));
  let at = 0;
  for (const block of blocks) {
    channels.forEach((channel, i) => channel.set(block[i], at));
    at += block[0].length;
  }
  return { sampleRate, bits, channels };
}

/** One frame: a piece of the sound, for all channels. */
function readFrame(reader: BitReader, channelCount: number, bits: number): Float64Array[] {
  if (reader.read(14) !== 0x3ffe) { throw new Error('The FLAC file is damaged.'); }
  reader.read(2);
  const sizeCode = reader.read(4);
  const rateCode = reader.read(4);
  const layout = reader.read(4);
  reader.read(4);   // the number of bits per sample again
  // The frame's number, stored like a UTF-8 letter: the first byte tells how many bytes follow.
  const first = reader.read(8);
  for (let mask = 0x40; first >= 0xc0 && first & mask; mask >>= 1) { reader.read(8); }

  const size = sizeCode === 1 ? 192
    : sizeCode >= 2 && sizeCode <= 5 ? 576 << (sizeCode - 2)
    : sizeCode === 6 ? reader.read(8) + 1
    : sizeCode === 7 ? reader.read(16) + 1
    : 256 << (sizeCode - 8);
  if (rateCode === 12) { reader.read(8); } else if (rateCode === 13 || rateCode === 14) { reader.read(16); }
  reader.read(8);   // a checksum of the header

  // Stereo can be stored as one channel plus the difference ("side"), which needs one more bit.
  const side = layout === 8 ? 1 : layout === 9 ? 0 : layout === 10 ? 1 : -1;
  const parts = Array.from({ length: channelCount }, (_, i) => readChannel(reader, size, bits + (i === side ? 1 : 0)));
  const [a, b] = parts;
  for (let i = 0; side >= 0 && i < size; i++) {
    if (layout === 8) { b[i] = a[i] - b[i]; }                  // left, difference
    else if (layout === 9) { a[i] += b[i]; }                   // difference, right
    else {                                                     // middle, difference
      const sum = a[i] * 2 + Math.abs(b[i] % 2);
      const difference = b[i];
      a[i] = (sum + difference) / 2;
      b[i] = (sum - difference) / 2;
    }
  }
  reader.align();
  reader.read(16);   // a checksum of the frame
  return parts;
}

/** The samples of one channel in one frame. */
function readChannel(reader: BitReader, size: number, bits: number): Float64Array {
  const samples = new Float64Array(size);
  reader.read(1);
  const kind = reader.read(6);
  // Low bits that are zero in every sample are left out, and put back at the end.
  const wasted = reader.read(1) ? reader.readZeros() + 1 : 0;
  bits -= wasted;

  if (kind === 0) {
    samples.fill(reader.readSigned(bits));          // every sample is the same, such as silence
  } else if (kind === 1) {
    for (let i = 0; i < size; i++) { samples[i] = reader.readSigned(bits); }   // not compressed
  } else if (kind >= 8 && kind <= 12) {
    predict(reader, samples, bits, kind - 8);
  } else if (kind >= 32) {
    predict(reader, samples, bits, kind - 31, true);
  } else {
    throw new Error('The FLAC file is damaged.');
  }
  if (wasted) { for (let i = 0; i < size; i++) { samples[i] *= 2 ** wasted; } }
  return samples;
}

/** Fills in samples with a prediction from the `order` samples before each one, plus the stored differences. */
function predict(reader: BitReader, samples: Float64Array, bits: number, order: number, ownFormula = false): void {
  for (let i = 0; i < order; i++) { samples[i] = reader.readSigned(bits); }
  let formula = FIXED_FORMULAS[order], divide = 1;
  if (ownFormula) {
    const precision = reader.read(4) + 1;
    divide = 2 ** reader.readSigned(5);
    formula = Array.from({ length: order }, () => reader.readSigned(precision));
  }
  readDifferences(reader, samples, order);
  for (let i = order; i < samples.length; i++) {
    let sum = 0;
    for (let j = 0; j < order; j++) { sum += formula[j] * samples[i - 1 - j]; }
    samples[i] += Math.floor(sum / divide);
  }
}

/** Reads the differences: small numbers, stored in as few bits as possible ("Rice coding"). */
function readDifferences(reader: BitReader, samples: Float64Array, order: number): void {
  const parameterBits = reader.read(2) === 1 ? 5 : 4;
  const parts = 1 << reader.read(4);
  let i = order;
  for (let part = 1; part <= parts; part++) {
    const end = (samples.length / parts) * part;
    const parameter = reader.read(parameterBits);
    if (parameter === (1 << parameterBits) - 1) {
      const plainBits = reader.read(5);   // this part is stored as ordinary numbers
      for (; i < end; i++) { samples[i] = reader.readSigned(plainBits); }
      continue;
    }
    for (; i < end; i++) {
      const value = reader.readZeros() * 2 ** parameter + reader.read(parameter);
      samples[i] = value % 2 === 0 ? value / 2 : -(value + 1) / 2;   // 0, -1, 1, -2, 2, ...
    }
  }
}
