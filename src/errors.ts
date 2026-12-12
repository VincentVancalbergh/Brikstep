/**
 * Error types used across Brikstep.
 *
 * Every error Brikstep raises on purpose is a BrikstepError. It carries two texts:
 *   - message: a short, friendly sentence for the user (shown in notifications and in the UI),
 *   - detail: optional technical information (shown only in the "Brikstep" output channel).
 * The subclasses say where the problem came from, so the code that catches an error can
 * react differently, for example by offering to open the file when the document cannot be read.
 *
 * This file does not import VS Code, so the parts that use it can still be unit tested.
 */

/** Base class for every error Brikstep raises on purpose. */
export class BrikstepError extends Error {
  constructor(message: string, public readonly detail?: string) {
    super(message);
    // `name` shows up in logs; using the class name makes it clear which kind of error it was.
    this.name = new.target.name;
  }
}

/** The design document's Markdown could not be understood. `line` is 1-based. */
export class GddParseError extends BrikstepError {
  constructor(message: string, public readonly line?: number) {
    super(line ? `${message} (line ${line})` : message);
  }
}

/** A text model (Ollama or a hosted provider) failed or gave an unusable answer. */
export class AiError extends BrikstepError {}

/** ComfyUI failed, was unreachable, or returned no image. */
export class ComfyError extends BrikstepError {}

/** The user cancelled a long-running action. Not a failure: callers stop quietly. */
export class CancelledError extends BrikstepError {
  constructor() {
    super('Cancelled.');
  }
}

/** Turns anything that was thrown into a readable sentence. */
export function errorMessage(error: unknown): string {
  if (error instanceof Error) { return error.message; }
  return String(error);
}
