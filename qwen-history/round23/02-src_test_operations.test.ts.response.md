### FILE: src/test/operations.test.ts

```typescript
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
  listOllamaModels 
} from "../ai/operations";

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
    assert.instanceOf(createBackend({ provider: 'ollama', model: 'm' }, 'http://h:1'), OllamaBackend);
    const hostedBackend = createBackend({ provider: 'gemini', model: 'x' }, 'http://h:1');
    assert.instanceOf(hostedBackend, HostedBackend);
    await assert.rejects(hostedBackend.generate('test'), /not supported yet/);
  });

  it('OllamaBackend.generate calls the right endpoint', async () => {
    // Protects that OllamaBackend.generate calls the correct API endpoint with the right parameters
    let recordedUrl: string | null = null;
    let recordedInit: RequestInit | null = null;
    const stubFetch = (url: string, init: RequestInit) => {
      recordedUrl = url;
      recordedInit = init;
      return Promise.resolve({
        ok: true,
        json: async () => ({ response: 'hello' })
      });
    };

    globalThis.fetch = stubFetch as unknown as typeof fetch;
    try {
      const backend = new OllamaBackend('http://h:1/', 'm');
      const result = await backend.generate('hi');
      assert.strictEqual(recordedUrl, 'http://h:1/api/generate');
      assert.deepStrictEqual(JSON.parse((recordedInit as RequestInit).body as string), { model: 'm', prompt: 'hi', stream: false });
      assert.strictEqual(result, 'hello');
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
```

<!-- done: tokens=1048 seconds=126 -->
