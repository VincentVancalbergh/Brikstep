// This file contains tests for the storage module, which handles saving and loading design files.
// A temporary file in the OS temp folder is used to avoid leaving files behind after tests are run.
// The afterEach function ensures that the temporary file is deleted after each test.

import { describe, it, afterEach } from "node:test";
import * as assert from "node:assert/strict";
import { DesignFile, loadDesignFile, saveDesignFile, parseDesign, serializeDesign } from "../storage";
import { createEmptyDesign, addEntity } from "../model/designDocument";
import * as os from 'node:os';
import * as path from 'node:path';
import * as fs from 'node:fs/promises';

describe("Storage Tests", () => {
  const testFilePath = path.join(os.tmpdir(), `brikstep-test-${process.pid}.json`);

  afterEach(async () => {
    try {
      await fs.unlink(testFilePath);
    } catch (error) {
      // File might not exist, ignore error
    }
  });

  // Test that a design document can be saved and then loaded back without losing data.
  it("should round trip a design document", async () => {
    const originalDesign = createEmptyDesign();
    addEntity(originalDesign, { id: "1", name: "Test Entity", description: "A test entity", visualHints: [], animations: [], soundEffects: [], mechanics: {} });

    const designFile: DesignFile = {
      schemaVersion: 1,
      design: originalDesign
    };

    await saveDesignFile(testFilePath, designFile);
    const loadedDesignFile = await loadDesignFile(testFilePath);

    assert.deepEqual(loadedDesignFile, designFile);
  });

  // Test that parsing a design file with an unknown schema version throws an error.
  it("should reject unknown schemaVersion", () => {
    const invalidJson = JSON.stringify({ schemaVersion: 2, design: {} });
    assert.throws(() => parseDesign(invalidJson), {
      message: "Unsupported schema version: 2"
    });
  });

  // Test that parsing malformed JSON throws a SyntaxError.
  it("should reject malformed JSON", () => {
    const malformedJson = "{ invalid json }";
    assert.throws(() => parseDesign(malformedJson), SyntaxError);
  });
});
