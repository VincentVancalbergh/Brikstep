/**
 * Linked files: files the user links to a UI element, level or entity in its detail card (its
 * Files list), such as concept images or models made before the project used Brikstep.
 *
 * The design document stores each file's path relative to the document's own folder, with
 * forward slashes ("assets/slime/front.png", "../art/logo.png"), so the document keeps working
 * when the project folder moves or is opened on another computer. Only a file on another drive
 * than the document is stored with its full path.
 *
 * This file uses Node's own path and file functions, not VS Code's, so it can be unit tested.
 */

import { promises as fs } from 'fs';
import * as path from 'path';
import type { DesignDocument, LinkedFile } from './model/designDocument';

/** The path to store for a file (given as a full path), relative to the design document's folder. */
export function storedPath(gddPath: string, filePath: string): string {
  const relative = path.relative(path.dirname(gddPath), filePath);
  // On Windows, a file on another drive has no relative path: path.relative returns a full path.
  return (path.isAbsolute(relative) ? filePath : relative).replace(/\\/g, '/');
}

/** The full path of a stored path (relative to the design document's folder, or already full). */
export function fullPath(gddPath: string, stored: string): string {
  return path.isAbsolute(stored) ? path.normalize(stored) : path.join(path.dirname(gddPath), stored);
}

/** The name to give a file in its Files list when the user did not type one: its file name without extension. */
export function nameOfFile(filePath: string): string {
  return path.basename(filePath, path.extname(filePath));
}

/** Every linked file of the document, from all three trees. */
export function allLinkedFiles(doc: DesignDocument): LinkedFile[] {
  return [...doc.ui, ...doc.levels, ...doc.entities].flatMap(item => item.files ?? []);
}

/** The stored paths of linked files that do not exist (entries without a path are not counted). */
export async function missingFiles(gddPath: string, doc: DesignDocument): Promise<string[]> {
  const paths = [...new Set(allLinkedFiles(doc).map(f => f.path).filter(p => p.trim()))];
  const missing: string[] = [];
  await Promise.all(paths.map(async p => {
    try { await fs.access(fullPath(gddPath, p)); } catch { missing.push(p); }
  }));
  return missing;
}
