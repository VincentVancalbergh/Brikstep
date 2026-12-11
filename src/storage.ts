// This file contains functions to save and load design documents as JSON files.
// It includes a schema version in the saved files to allow for future migrations
// when the file format changes.

import { promises as fs } from 'fs';
import { DesignDocument } from './model/designDocument';

/**
 * Represents a design file with a schema version and the actual design document.
 */
export interface DesignFile {
  schemaVersion: number;
  design: DesignDocument;
}

/**
 * Parses a JSON string into a DesignFile.
 * Throws an error if the schema version is unsupported.
 * @param json - The JSON string to parse.
 * @returns The parsed DesignFile.
 * @throws Will throw an error if the schema version is not 1.
 */
export function parseDesign(json: string): DesignFile {
  const data = JSON.parse(json);
  if (data.schemaVersion !== 1) {
    throw new Error(`Unsupported schema version: ${data.schemaVersion}`);
  }
  return data;
}

/**
 * Serializes a DesignFile into a JSON string.
 * @param designFile - The DesignFile to serialize.
 * @returns The serialized JSON string.
 */
export function serializeDesign(designFile: DesignFile): string {
  return JSON.stringify(designFile, null, 2);
}

/**
 * Loads a design file from a given file path.
 * @param filePath - The path to the design file.
 * @returns A Promise that resolves to the loaded DesignFile.
 */
export async function loadDesignFile(filePath: string): Promise<DesignFile> {
  const fileContent = await fs.readFile(filePath, 'utf-8');
  return parseDesign(fileContent);
}

/**
 * Saves a design file to a given file path.
 * @param filePath - The path to save the design file.
 * @param designFile - The DesignFile to save.
 * @returns A Promise that resolves when the file is saved.
 */
export async function saveDesignFile(filePath: string, designFile: DesignFile): Promise<void> {
  const serialized = serializeDesign(designFile);
  await fs.writeFile(filePath, serialized, 'utf-8');
}
