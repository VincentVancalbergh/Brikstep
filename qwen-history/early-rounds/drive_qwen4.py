"""Round 4: regenerate the files that broke the test build, with explicit rules, then run the tests in a fix loop.

Reuses the prompt and test helpers from drive_qwen3 (imported; its main() is not run).
"""
import os
import sys

sys.path.insert(0, os.environ["TEMP"].replace("\\", "/") + "/claude/s/624169267489/scratchpad")
import drive_qwen3 as d  # noqa: E402

RULES = """
Hard rules (the previous attempt broke on these):
- Every symbol that other files use MUST be marked with the `export` keyword (`export interface`, `export function`, `export const`, `export type`).
  A file without any `export` is not a module and cannot be imported.
- Test files must import the test API explicitly, exactly as:
    import { describe, it } from "node:test";
    import * as assert from "node:assert/strict";
  Do not use jest, mocha or expect. Use assert.equal, assert.deepEqual, assert.ok and assert.throws.
- tsconfig.json must use: "target": "ES2022", "module": "commonjs", "lib": ["ES2022"], "types": ["node"], "strict": true,
  "outDir": "./out", "rootDir": "./src", "esModuleInterop": true, "skipLibCheck": true. Include "src/**/*".
- src/export.ts must exist and export exportMarkdown(doc).
"""

d.PLATFORM_NOTE = d.PLATFORM_NOTE + RULES

REGEN = [
    ("tsconfig.json", "TypeScript config as described in the hard rules."),
    ("src/model/designDocument.ts", "The design document model from the README's 'Game design section'. Every type and function must be exported. Include createEmptyDesign, addEntity, reParentEntity(doc, id, newParentId) which throws Error on cycles and unknown ids, and entityChain(doc, id)."),
    ("src/model/presets.ts", "Preset functions for the README's genre presets. Export presetNames() and createPreset(name). Import the model with an explicit named import of exported symbols."),
    ("src/storage.ts", "Save and load a design document as JSON with schemaVersion 1. Export parseDesign, serializeDesign, loadDesignFile and saveDesignFile."),
    ("src/export.ts", "Export exportMarkdown(doc) returning a Markdown design document with one section per area of the README's Game design section, in README order. Every section heading present even when empty."),
    ("src/test/designDocument.test.ts", "node:test tests for the model: empty design, preset creation, entity add, re-parent, cycle rejection throws, unknown id throws, entityChain order."),
    ("src/test/storage.test.ts", "node:test tests for storage: round trip, unknown schemaVersion rejected, malformed JSON rejected."),
    ("src/test/export.test.ts", "node:test test for exportMarkdown: output contains every section heading from the README's Game design section."),
]


def regenerate():
    for rel, purpose in REGEN:
        d.log(f"regen: {rel}")
        files = d.produce(rel, purpose, None)
        if rel in files:
            d.write(rel, files[rel])
            d.log(f"  wrote {rel}")
        elif len(files) == 1:
            path, text = next(iter(files.items()))
            d.write(rel, text)
            d.log(f"  wrote {rel} (model used path {path})")
        else:
            d.log(f"  no parseable output for {rel}; returned {list(files)}")


def test_loop(max_rounds=4):
    for n in range(1, max_rounds + 1):
        code, out = d.install_and_test()
        d.log(f"test round {n}: exit={code}")
        d.log(out[-1200:])
        if code == 0:
            d.log("all tests pass")
            return True
        failing = [p for p in d.paths_from_output(out) if d.read(p) is not None]
        fixed = d.fix(out, failing)
        if not fixed:
            d.log("fix round returned no parseable files; stopping")
            return False
        for path, text in fixed.items():
            d.write(path, text)
            d.log(f"  fixed {path}")
    return False


if __name__ == "__main__":
    d.log("round 4: regenerate with explicit rules")
    regenerate()
    ok = test_loop()
    d.log(f"round 4 finished, tests pass={ok}")
