// This file contains tests for the operations module in the Brikstep VS Code extension.
// It verifies the correctness of various functions and classes defined in src/ai/operations.ts.

import { describe, it, beforeEach, afterEach } from "node:test";
import * as assert from "node:assert/strict";
import { 
  DEFAULT_OPERATION_SETTINGS, 
  OPERATION_NAMES, 
  withDefaults, 
  createBackend, 
  OllamaBackend, 
  HostedBackend, 
  listOllamaModels,
  checkOllama
} from "../ai/operations";
import { CancelledError } from "../errors";

/** A fake Response whose body streams the given lines, the way Ollama streams an answer. */
function streamResponse(lines: string[]) {
  const encoder = new TextEncoder();
  return {
    ok: true,
    body: new ReadableStream<Uint8Array>({
      start(controller) {
        // Split one line across two chunks, as a real network may do.
        const all = lines.join('\n') + '\n';
        const middle = Math.floor(all.length / 2);
        controller.enqueue(encoder.encode(all.slice(0, middle)));
        controller.enqueue(encoder.encode(all.slice(middle)));
        controller.close();
      },
    }),
  };
}

/** A fake fetch for Ollama: /api/tags lists model "m", /api/generate streams "hel" + "lo". */
function fakeOllama(calls: { url: string; init?: RequestInit }[]) {
  return (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    if (url.endsWith('/api/tags')) {
      return Promise.resolve({ ok: true, json: async () => ({ models: [{ name: 'm:latest' }] }) });
    }
    return Promise.resolve(streamResponse([JSON.stringify({ response: 'hel', done: false }), JSON.stringify({ response: 'lo', done: true })]));
  };
}

describe('Operations Module Tests', () => {
  it('DEFAULT_OPERATION_SETTINGS has an entry for every name in OPERATION_NAMES', () => {
    // Protects that all operation names have corresponding settings in DEFAULT_OPERATION_SETTINGS
    for (const name of OPERATION_NAMES) {
      assert.ok(DEFAULT_OPERATION_SETTINGS[name], `Missing setting for operation: ${name}`);
    }
  });

  it('withDefaults(undefined) deep-equals DEFAULT_OPERATION_SETTINGS; withDefaults({ draft_mechanics: { model: \'llama3\' } }) keeps provider \'ollama\' and uses model \'llama3\' for draft_mechanics while the others stay default', () => {
    // Protects that withDefaults correctly applies default settings
    assert.deepStrictEqual(withDefaults(undefined), DEFAULT_OPERATION_SETTINGS);
    const customSettings = withDefaults({ draft_mechanics: { model: 'llama3' } });
    assert.strictEqual(customSettings.draft_mechanics.model, 'llama3');
    assert.strictEqual(customSettings.draft_mechanics.provider, 'ollama');
    for (const name of OPERATION_NAMES) {
      if (name !== 'draft_mechanics') {
        assert.deepStrictEqual(customSettings[name], DEFAULT_OPERATION_SETTINGS[name]);
      }
    }
  });

  it('createBackend({ provider: \'ollama\', model: \'m\' }, \'http://h:1\') returns an OllamaBackend; createBackend({ provider: \'gemini\', model: \'x\' }, \'http://h:1\') returns a HostedBackend whose generate rejects with /not supported yet/', async () => {
    // Protects that createBackend returns the correct backend instance based on the provider
    assert.ok(createBackend({ provider: 'ollama', model: 'm' }, 'http://h:1') instanceof OllamaBackend);
    const hostedBackend = createBackend({ provider: 'gemini', model: 'x' }, 'http://h:1');
    assert.ok(hostedBackend instanceof HostedBackend);
    await assert.rejects(hostedBackend.generate('test'), /not supported yet/);
  });

  it('OllamaBackend.generate checks Ollama once, then streams the answer and reports progress', async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    globalThis.fetch = fakeOllama(calls) as unknown as typeof fetch;
    try {
      const backend = new OllamaBackend('http://h:1/', 'm');
      const progress: string[] = [];
      assert.strictEqual(await backend.generate('hi', { onText: t => progress.push(t) }), 'hello');
      assert.deepStrictEqual(calls.map(c => c.url), ['http://h:1/api/tags', 'http://h:1/api/generate']);
      assert.deepStrictEqual(JSON.parse(String(calls[1].init?.body)), { model: 'm', prompt: 'hi', stream: true });
      assert.strictEqual(progress[progress.length - 1], 'hello');
      // A second call skips the check.
      await backend.generate('again');
      assert.strictEqual(calls.filter(c => c.url.endsWith('/api/tags')).length, 1);
    } finally {
      globalThis.fetch = fetch;
    }
  });

  it('checkOllama explains an unreachable server, a timeout and a missing model', async () => {
    try {
      globalThis.fetch = (() => Promise.reject(new TypeError('fetch failed'))) as unknown as typeof fetch;
      await assert.rejects(checkOllama('http://h:1', 'm'), /not reachable at http:\/\/h:1/);
      globalThis.fetch = (() => Promise.reject(Object.assign(new Error('timed out'), { name: 'TimeoutError' }))) as unknown as typeof fetch;
      await assert.rejects(checkOllama('http://h:1', 'm'), /did not answer within 10 seconds/);
      globalThis.fetch = fakeOllama([]) as unknown as typeof fetch;
      await assert.rejects(checkOllama('http://h:1', 'other'), /"other" is not installed/);
      await checkOllama('http://h:1', 'm');
    } finally {
      globalThis.fetch = fetch;
    }
  });

  it('OllamaBackend.generate turns a cancelled request into CancelledError', async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const fake = fakeOllama(calls);
    globalThis.fetch = ((url: string, init?: RequestInit) => url.endsWith('/api/generate')
      ? Promise.reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))
      : fake(url, init)) as unknown as typeof fetch;
    try {
      const controller = new AbortController();
      controller.abort();
      await assert.rejects(new OllamaBackend('http://h:1', 'm').generate('hi', { signal: controller.signal }), CancelledError);
    } finally {
      globalThis.fetch = fetch;
    }
  });

  it('listOllamaModels returns the names from a stubbed { models: [{ name: \'a\' }, { name: \'b\' }] } response, and returns [] when the stubbed fetch rejects', async () => {
    // Protects that listOllamaModels correctly handles successful and failed fetch responses
    const stubFetchSuccess = () => Promise.resolve({
      ok: true,
      json: async () => ({ models: [{ name: 'a' }, { name: 'b' }] })
    });
    const stubFetchFail = () => Promise.reject(new Error('Fetch failed'));

    globalThis.fetch = stubFetchSuccess as unknown as typeof fetch;
    try {
      const models = await listOllamaModels('http://h:1');
      assert.deepStrictEqual(models, ['a', 'b']);
    } finally {
      globalThis.fetch = fetch;
    }

    globalThis.fetch = stubFetchFail as unknown as typeof fetch;
    try {
      const models = await listOllamaModels('http://h:1');
      assert.deepStrictEqual(models, []);
    } finally {
      globalThis.fetch = fetch;
    }
  });
});
