/**
 * Running AI operations with Claude Code, Anthropic's "claude" command-line tool.
 *
 * Brikstep starts "claude" in print mode (-p): it sends the prompt, Claude answers once, and the
 * program ends. Claude uses the account that "claude" is signed in to (run "claude" once in a
 * terminal to sign in). Brikstep turns off all of Claude Code's tools, so Claude only writes text
 * and cannot read or change files or run commands.
 *
 * The answer comes as a stream of JSON lines (--output-format stream-json), so progress can be
 * shown while Claude writes, the same way as with Ollama.
 *
 * This file does not import VS Code, so it is unit tested.
 */

import { spawn as nodeSpawn, execFile, ChildProcess } from 'child_process';
import { tmpdir } from 'os';
import { AiError, CancelledError } from '../errors';
import type { Backend, GenerateOptions } from './operations';

/** The program name. On Windows npm installs it as "claude.cmd", which needs a shell to run. */
export const CLAUDE_COMMAND = 'claude';

/** Model names Claude Code accepts as short aliases; it picks the latest model of each family. */
export const CLAUDE_MODEL_ALIASES = ['sonnet', 'opus', 'haiku', 'fable'];

/** What Brikstep found out about one Claude model for the signed-in account. */
export interface ClaudeModelInfo {
  /** The alias passed to "claude --model", such as "sonnet". */
  alias: string;
  /** The full name Claude Code chose for the alias, such as "claude-sonnet-5-5", when known. */
  fullName?: string;
  /** Whether the account may use the model: true, false, or undefined when it could not be checked. */
  available?: boolean;
  /** Why the model cannot be used, in Claude Code's words. */
  reason?: string;
}

/** How long "claude --version" may take before Brikstep decides Claude Code is not working. */
export const CLAUDE_CHECK_TIMEOUT_MS = 10000;

/** The function that starts a program; passed in so tests can use a fake "claude". */
export type Spawner = (args: string[]) => ChildProcess;

/** What one line of Claude Code's stream adds to the answer. */
export interface StreamLine {
  /** New text of the answer, if the line carries some. */
  delta?: string;
  /** Set on the last line: the whole answer, or an error message when isError is true. */
  result?: string;
  isError?: boolean;
}

/**
 * Reads one line of "claude -p --output-format stream-json --include-partial-messages".
 * Lines of other kinds (start-up information, usage figures) give an empty object.
 */
export function readStreamLine(line: string): StreamLine {
  let data: {
    type?: string; subtype?: string; result?: unknown; is_error?: boolean; errors?: unknown;
    event?: { type?: string; delta?: { type?: string; text?: string } };
  };
  try {
    data = JSON.parse(line);
  } catch {
    return {};   // not JSON, for example a warning printed by Node; ignore it
  }
  if (data.type === 'stream_event' && data.event?.type === 'content_block_delta' && data.event.delta?.type === 'text_delta') {
    return { delta: data.event.delta.text ?? '' };
  }
  if (data.type === 'result') {
    const isError = data.is_error === true || data.subtype !== 'success';
    const result = typeof data.result === 'string' ? data.result
      : Array.isArray(data.errors) ? data.errors.join('; ') : (data.subtype ?? '');
    return { result, isError };
  }
  return {};
}

/** Puts double quotes around an argument for the Windows command shell. */
function quoteForShell(arg: string): string {
  return `"${arg.replace(/"/g, '""')}"`;
}

/**
 * Starts "claude" with the given arguments. On Windows "claude" is a .cmd file, which Node can only
 * start through the command shell; every argument is quoted, and only fixed options and a checked
 * model name are passed this way. The prompt goes through standard input, never the command line.
 */
export const spawnClaude: Spawner = (args: string[]) => {
  const windows = process.platform === 'win32';
  const options = {
    // Run outside the game project, so Claude Code does not read project files such as CLAUDE.md.
    cwd: tmpdir(),
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe'] as ('pipe')[],
  };
  if (windows) {
    // One command line, with every argument quoted, for the Windows command shell.
    return nodeSpawn([CLAUDE_COMMAND, ...args.map(quoteForShell)].join(' '), { ...options, shell: true });
  }
  return nodeSpawn(CLAUDE_COMMAND, args, {
    // Run outside the game project, so Claude Code does not read project files such as CLAUDE.md.
    cwd: tmpdir(),
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
};

/** Stops a running "claude", including the programs it started (the shell on Windows). */
function stop(child: ChildProcess): void {
  if (child.exitCode !== null) { return; }
  if (process.platform === 'win32' && child.pid) {
    // Killing the shell alone would leave Claude Code running; taskkill /T stops the whole tree.
    execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], () => undefined);
  } else {
    child.kill();
  }
}

/** Model names are passed on the command line, so only plain names such as "sonnet" or "claude-opus-5-5" are allowed. */
function checkModelName(model: string): void {
  if (!/^[A-Za-z0-9._\-[\]]+$/.test(model)) {
    throw new AiError(`"${model}" is not a valid Claude model name. Use for example "sonnet", "opus" or "haiku" in the AI models section.`);
  }
}

/**
 * Checks quickly that the "claude" program can be started, so a missing installation is reported
 * within seconds. Whether it is signed in shows only when Claude answers; that error is explained too.
 */
export async function checkClaudeCode(spawner: Spawner = spawnClaude): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const child = spawner(['--version']);
    let output = '';
    const timer = setTimeout(() => {
      stop(child);
      reject(new AiError(`Claude Code did not answer within ${CLAUDE_CHECK_TIMEOUT_MS / 1000} seconds. Try running "claude --version" in a terminal.`));
    }, CLAUDE_CHECK_TIMEOUT_MS);
    child.stdout?.on('data', chunk => { output += String(chunk); });
    child.stderr?.on('data', chunk => { output += String(chunk); });
    child.on('error', error => {
      clearTimeout(timer);
      reject(notInstalled(String(error)));
    });
    child.on('close', code => {
      clearTimeout(timer);
      if (code === 0 && /claude code/i.test(output)) { resolve(); } else { reject(notInstalled(output.trim() || `exit code ${code}`)); }
    });
    child.stdin?.end();
  });
}

function notInstalled(detail: string): AiError {
  return new AiError('Claude Code could not be started. Install it (see claude.com/claude-code), run "claude" once in a terminal to sign in, then restart VS Code so it finds the program.', detail);
}

/** The options every "claude" run gets: one answer, streamed, no tools, nothing saved. */
function printArgs(model: string): string[] {
  return [
    '-p',                                 // answer once and end, without the interactive screen
    '--output-format', 'stream-json',     // the answer as JSON lines, while it is written
    '--verbose',                          // needed by stream-json
    '--include-partial-messages',         // send the text in small pieces, not only at the end
    '--no-session-persistence',           // do not keep this conversation in Claude Code's history
    '--strict-mcp-config',                // do not start the user's MCP servers
    '--tools', '',                        // no tools: Claude only writes text
    '--model', model,
  ];
}

/**
 * Finds out which Claude models the signed-in account may use. Claude Code has no command that
 * lists them, so Brikstep asks each model for a one-word reply: a model the plan does not include
 * is refused at once (without using any usage), the others answer in a few seconds and use a tiny
 * amount of usage. All models are asked at the same time.
 */
export async function checkClaudeModels(spawner: Spawner = spawnClaude, aliases: string[] = CLAUDE_MODEL_ALIASES): Promise<ClaudeModelInfo[]> {
  return Promise.all(aliases.map(alias => new Promise<ClaudeModelInfo>(resolve => {
    const info: ClaudeModelInfo = { alias };
    let child: ChildProcess;
    try {
      child = spawner(printArgs(alias));
    } catch (error) {
      resolve({ ...info, reason: String(error) });
      return;
    }
    let pending = '';
    const timer = setTimeout(() => { stop(child); }, 60000);
    child.stdout?.on('data', chunk => {
      pending += String(chunk);
      const lines = pending.split('\n');
      pending = lines.pop()!;
      for (const line of lines) {
        try {
          const data = JSON.parse(line) as { type?: string; subtype?: string; model?: string };
          if (data.type === 'system' && data.subtype === 'init' && data.model) { info.fullName = data.model; }
        } catch { /* not JSON */ }
        const part = readStreamLine(line);
        if (part.result !== undefined) {
          info.available = !part.isError;
          if (part.isError) { info.reason = part.result; }
        }
      }
    });
    child.on('error', error => { clearTimeout(timer); resolve({ ...info, reason: String(error) }); });
    child.on('close', () => { clearTimeout(timer); resolve(info); });
    child.stdin?.end('Reply with the single word: ok', 'utf8');
  })));
}

/** Runs operations with the "claude" command-line tool. */
export class ClaudeCodeBackend implements Backend {
  /** Remembers a successful checkClaudeCode, so a bulk run checks only once. */
  private checked = false;

  constructor(private model: string = 'sonnet', private spawner: Spawner = spawnClaude) {}

  async generate(prompt: string, options: GenerateOptions = {}): Promise<string> {
    checkModelName(this.model);
    if (!this.checked) {
      await checkClaudeCode(this.spawner);
      this.checked = true;
    }
    if (options.signal?.aborted) { throw new CancelledError(); }

    const child = this.spawner(printArgs(this.model));

    return await new Promise<string>((resolve, reject) => {
      let text = '';
      let result: StreamLine | undefined;
      let pending = '';
      let errors = '';
      const onAbort = () => stop(child);
      options.signal?.addEventListener('abort', onAbort);

      child.stdout?.on('data', chunk => {
        pending += String(chunk);
        const lines = pending.split('\n');
        pending = lines.pop()!;   // the last piece may be an unfinished line; keep it for the next round
        let changed = false;
        for (const line of lines) {
          if (!line.trim()) { continue; }
          const part = readStreamLine(line);
          if (part.delta) { text += part.delta; changed = true; }
          if (part.result !== undefined) { result = part; }
        }
        if (changed) { options.onText?.(text); }
      });
      child.stderr?.on('data', chunk => { errors += String(chunk); });
      child.on('error', error => {
        options.signal?.removeEventListener('abort', onAbort);
        reject(notInstalled(String(error)));
      });
      child.on('close', code => {
        options.signal?.removeEventListener('abort', onAbort);
        if (pending.trim()) {
          const part = readStreamLine(pending);
          if (part.result !== undefined) { result = part; }
        }
        if (options.signal?.aborted) { reject(new CancelledError()); return; }
        if (result?.isError) {
          const signedOut = /log ?in|logged in|authenticat|api key/i.test(result.result ?? '');
          reject(new AiError(signedOut
            ? 'Claude Code is not signed in. Run "claude" in a terminal, sign in, and try again.'
            : `Claude Code stopped with an error: ${result.result || 'no details'}`, `${result.result ?? ''}\n${errors}`.trim()));
          return;
        }
        if (!result) {
          reject(new AiError(`Claude Code ended without an answer (exit code ${code}). See the Brikstep output for details.`, errors.trim() || text));
          return;
        }
        // The result line holds the whole answer; the pieces are only for progress.
        resolve(result.result || text);
      });

      child.stdin?.end(prompt, 'utf8');
    });
  }
}
