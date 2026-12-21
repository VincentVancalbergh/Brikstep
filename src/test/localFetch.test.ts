// Tests for src/ai/localFetch.ts: requests to Ollama and ComfyUI that cannot get stuck.

import { describe, it, afterEach } from "node:test";
import * as assert from "node:assert/strict";
import { localFetch } from "../ai/localFetch";

const globals = globalThis as { fetch: typeof fetch; __vscodeOriginalFetch?: typeof fetch };
const realFetch = globals.fetch;
/** Behaves like VS Code's fetch when it is stuck: never answers and ignores the time limit. */
const stuck = (() => new Promise<Response>(() => undefined)) as typeof fetch;

describe("localFetch", () => {
  afterEach(() => { globals.fetch = realFetch; delete globals.__vscodeOriginalFetch; });

  it("uses Node's own fetch when VS Code has replaced the normal one", async () => {
    globals.fetch = stuck;
    globals.__vscodeOriginalFetch = async () => new Response("hello");
    assert.equal(await (await localFetch("http://x", { signal: AbortSignal.timeout(2000) })).text(), "hello");
  });

  it("uses the normal fetch outside VS Code", async () => {
    globals.fetch = async () => new Response("normal");
    assert.equal(await (await localFetch("http://x")).text(), "normal");
  });

  it("stops waiting at the time limit, even when the fetch ignores it", async () => {
    globals.fetch = stuck;
    // Cancelled by hand: Node's own timeout signals do not keep a test running.
    const controller = new AbortController();
    setTimeout(() => controller.abort(new Error("time is up")), 20);
    await assert.rejects(localFetch("http://x", { signal: controller.signal }), /time is up/);
  });

  it("does not wait when it was cancelled beforehand", async () => {
    globals.fetch = stuck;
    await assert.rejects(localFetch("http://x", { signal: AbortSignal.abort(new Error("cancelled")) }), /cancelled/);
  });
});
