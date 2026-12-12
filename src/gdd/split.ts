/**
 * Splitting a long source document into parts small enough for the AI model (used by GDD Import).
 *
 * A model can only read and write a limited amount of text at once (its "context", counted in
 * tokens; a token is roughly a short word or a few characters). When a prompt is too long, Ollama
 * silently drops its beginning, where the instructions are, and the answer becomes useless.
 * So long files are cut into parts first, preferably at headings, and each part is imported on its own.
 *
 * This file does not import VS Code, so it is unit tested.
 */

/**
 * A rough token count. Real counts depend on the model; about 3.5 characters per token is a
 * cautious average for English text, so the estimate errs on the large side.
 */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 3.5);
}

/**
 * Cuts `text` into parts of at most `maxTokens` (estimated). It prefers to cut before a Markdown
 * heading, then at an empty line, then at a line break, and only cuts inside a line as a last resort.
 * Parts are packed as full as possible, so a short document stays in one part.
 */
export function splitForModel(text: string, maxTokens: number): string[] {
  const maxChars = Math.max(1, Math.floor(maxTokens * 3.5));
  const pieces = cut(text.trim(), maxChars, [/\n(?=#{1,6} )/, /\n\s*\n/, /\n/]);
  // Pack neighbouring pieces together while they fit.
  const parts: string[] = [];
  for (const piece of pieces) {
    const last = parts[parts.length - 1];
    if (last !== undefined && last.length + 2 + piece.length <= maxChars) {
      parts[parts.length - 1] = `${last}\n\n${piece}`;
    } else {
      parts.push(piece);
    }
  }
  return parts.filter(p => p.trim() !== '');
}

/** Splits with the first separator; pieces that are still too long are split with the next one. */
function cut(text: string, maxChars: number, separators: RegExp[]): string[] {
  if (text.length <= maxChars) { return [text]; }
  const [separator, ...rest] = separators;
  if (!separator) {
    // No separator left: cut the text into equal slices.
    const slices: string[] = [];
    for (let i = 0; i < text.length; i += maxChars) { slices.push(text.slice(i, i + maxChars)); }
    return slices;
  }
  return text.split(separator).map(p => p.trim()).filter(p => p !== '').flatMap(p => cut(p, maxChars, rest));
}
