// Tests for src/gdd/split.ts: cutting long documents into parts the AI model can handle.

import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import { estimateTokens, splitForModel } from "../gdd/split";

describe("splitForModel", () => {
  it("keeps a short document in one part", () => {
    assert.deepEqual(splitForModel("# Title\n\nSome text.", 1000), ["# Title\n\nSome text."]);
  });

  it("cuts before headings and packs sections while they fit", () => {
    const section = (n: number) => `## Section ${n}\n\n${'word '.repeat(40).trim()}`;
    const text = [1, 2, 3, 4].map(section).join("\n\n");
    // Each section is about 213 characters; 130 tokens is about 455 characters, so two sections fit per part.
    const parts = splitForModel(text, 130);
    assert.equal(parts.length, 2);
    assert.ok(parts[0].startsWith("## Section 1") && parts[0].includes("## Section 2"));
    assert.ok(parts[1].startsWith("## Section 3") && parts[1].includes("## Section 4"));
    for (const part of parts) { assert.ok(estimateTokens(part) <= 130); }
  });

  it("falls back to paragraphs, lines and finally fixed slices for text without headings", () => {
    const paragraphs = Array.from({ length: 6 }, (_, i) => `Paragraph ${i} ${'x'.repeat(100)}`).join("\n\n");
    for (const part of splitForModel(paragraphs, 40)) { assert.ok(part.length <= 140); }
    const oneLongLine = "y".repeat(1000);
    const slices = splitForModel(oneLongLine, 100);
    assert.equal(slices.join(""), oneLongLine);
    assert.ok(slices.every(s => s.length <= 350));
  });
});
