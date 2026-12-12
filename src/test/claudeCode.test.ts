// Tests for src/ai/claudeCode.ts: running operations with the "claude" command-line tool.
// A fake "claude" (a small object that behaves like a started program) stands in for the real one.

import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import type { ChildProcess } from "node:child_process";
import { ClaudeCodeBackend, readStreamLine, checkClaudeCode, checkClaudeModels } from "../ai/claudeCode";
import { CancelledError } from "../errors";

const delta = (text: string) => JSON.stringify({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text } } });
const result = (text: string, isError = false) => JSON.stringify({ type: 'result', subtype: 'success', is_error: isError, result: text });

/**
 * A fake "claude": answers "--version", and for a prompt prints the given lines and ends.
 * Records the arguments and the prompt it was given.
 */
function fakeClaude(lines: string[], seen: { args: string[][]; prompt: string } = { args: [], prompt: '' }, hang = false) {
  const spawner = (args: string[]) => {
    seen.args.push(args);
    const child = new EventEmitter() as EventEmitter & Partial<ChildProcess>;
    const stdout = new PassThrough(), stderr = new PassThrough(), stdin = new PassThrough();
    Object.assign(child, { stdout, stderr, stdin, pid: undefined, exitCode: null, kill: () => { child.emit('close', null); return true; } });
    let input = '';
    stdin.on('data', chunk => { input += String(chunk); });
    stdin.on('finish', () => {
      seen.prompt = args[0] === '--version' ? seen.prompt : input;
      const out = args[0] === '--version' ? ['2.1.337 (Claude Code)'] : lines;
      if (hang && args[0] !== '--version') { return; }
      setImmediate(() => {
        for (const line of out) { stdout.write(line + '\n'); }
        setImmediate(() => child.emit('close', 0));
      });
    });
    return child as ChildProcess;
  };
  return { spawner, seen };
}

describe("readStreamLine", () => {
  it("picks out text pieces and the final result, and ignores other lines", () => {
    assert.deepEqual(readStreamLine(delta('Hel')), { delta: 'Hel' });
    assert.deepEqual(readStreamLine(result('Hello')), { result: 'Hello', isError: false });
    assert.deepEqual(readStreamLine(JSON.stringify({ type: 'system', subtype: 'init' })), {});
    assert.deepEqual(readStreamLine('(node:1) a warning'), {});
  });
});

describe("ClaudeCodeBackend", () => {
  it("sends the prompt on standard input, turns off tools, and reports progress", async () => {
    const { spawner, seen } = fakeClaude([delta('Hello '), delta('world'), result('Hello world')]);
    const progress: string[] = [];
    const answer = await new ClaudeCodeBackend('sonnet', spawner).generate('Say hello', { onText: t => progress.push(t) });
    assert.equal(answer, 'Hello world');
    assert.equal(seen.prompt, 'Say hello');
    assert.deepEqual(progress, ['Hello ', 'Hello world']);
    const args = seen.args[1];
    assert.ok(args.includes('-p'));
    assert.equal(args[args.indexOf('--tools') + 1], '');
    assert.equal(args[args.indexOf('--model') + 1], 'sonnet');
    assert.ok(!args.includes('Say hello'), 'the prompt is never put on the command line');
  });

  it("explains a signed-out Claude Code", async () => {
    const { spawner } = fakeClaude([result('Not logged in · Please run /login', true)]);
    await assert.rejects(new ClaudeCodeBackend('sonnet', spawner).generate('x'), /not signed in/);
  });

  it("refuses model names that are not plain names", async () => {
    const { spawner } = fakeClaude([]);
    await assert.rejects(new ClaudeCodeBackend('sonnet & del *', spawner).generate('x'), /not a valid Claude model name/);
  });

  it("stops when cancelled", async () => {
    const { spawner } = fakeClaude([], undefined, true);
    const controller = new AbortController();
    const running = new ClaudeCodeBackend('sonnet', spawner).generate('x', { signal: controller.signal });
    setTimeout(() => controller.abort(), 20);
    await assert.rejects(running, CancelledError);
  });

  it("checkClaudeCode reports a missing program", async () => {
    const spawner = () => {
      const child = new EventEmitter() as EventEmitter & Partial<ChildProcess>;
      Object.assign(child, { stdout: new PassThrough(), stderr: new PassThrough(), stdin: new PassThrough() });
      setImmediate(() => child.emit('error', new Error('spawn claude ENOENT')));
      return child as ChildProcess;
    };
    await assert.rejects(checkClaudeCode(spawner), /could not be started/);
  });
});

describe("checkClaudeModels", () => {
  it("marks models the plan refuses as unavailable, with Claude Code's reason", async () => {
    const init = (model: string) => JSON.stringify({ type: 'system', subtype: 'init', model });
    const spawner = (args: string[]) => {
      const alias = args[args.indexOf('--model') + 1];
      const lines = alias === 'fable'
        ? [init('claude-fable-5-2'), result('Fable 5.2 requires usage credits.', true)]
        : [init(`claude-${alias}-5-5`), result('ok')];
      return fakeClaude(lines).spawner(args);
    };
    const models = await checkClaudeModels(spawner, ['sonnet', 'fable']);
    assert.deepEqual(models, [
      { alias: 'sonnet', fullName: 'claude-sonnet-5-5', available: true },
      { alias: 'fable', fullName: 'claude-fable-5-2', available: false, reason: 'Fable 5.2 requires usage credits.' },
    ]);
  });
});
