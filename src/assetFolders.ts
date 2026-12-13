/**
 * The folders of generated files: Brikstep keeps the files it generates for an entity in
 * "assets/<entity id>/" next to the design document. When an entity gets a new ID, its folder is
 * renamed with it, so folder names stay as readable as the IDs.
 *
 * When Git tracks the files, the folder is moved with "git mv", so Git records a rename (and the
 * files' history follows them) instead of a deleted and a new folder. "git mv" moves the whole
 * folder, also files Git does not track yet.
 *
 * This file uses Node's own file functions instead of VS Code's (the files are always on this
 * computer), so it is unit tested with real folders and a real Git repository.
 */

import { promises as fs } from 'fs';
import { dirname, join } from 'path';
import { execFile } from 'child_process';

/** The assets folder next to a design document (given as a file path). */
export function assetsFolderOf(gddPath: string): string {
  return join(dirname(gddPath), 'assets');
}

/** The IDs of the entities that have a folder of generated files (every folder in assets/). */
export async function entitiesWithAssets(gddPath: string): Promise<string[]> {
  try {
    const entries = await fs.readdir(assetsFolderOf(gddPath), { withFileTypes: true });
    return entries.filter(e => e.isDirectory()).map(e => e.name);
  } catch {
    return [];   // no assets folder yet
  }
}

/** How a folder was moved: with Git, as a plain rename, or not at all (there was none). */
export type FolderMove = 'git' | 'rename' | 'none';

/**
 * Renames assets/<oldId> to assets/<newId>.
 * @throws Error when assets/<newId> already exists, or the move fails.
 */
export async function moveAssetFolder(gddPath: string, oldId: string, newId: string): Promise<FolderMove> {
  const assets = assetsFolderOf(gddPath);
  if (!(await exists(join(assets, oldId)))) { return 'none'; }
  if (await exists(join(assets, newId))) {
    throw new Error(`The folder assets/${newId} already exists, so assets/${oldId} cannot be renamed to it. Move or remove assets/${newId} first.`);
  }
  if (await hasTrackedFiles(assets, oldId)) {
    await git(assets, ['mv', oldId, newId]);
    return 'git';
  }
  await fs.rename(join(assets, oldId), join(assets, newId));
  return 'rename';
}

/** True when Git is installed, the folder is in a repository, and Git tracks a file in `folder`. */
async function hasTrackedFiles(cwd: string, folder: string): Promise<boolean> {
  try {
    return (await git(cwd, ['ls-files', '--', folder])).trim() !== '';
  } catch {
    return false;   // no Git, or not a repository
  }
}

/** Runs git in `cwd` and returns what it printed. */
export function git(cwd: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile('git', args, { cwd, windowsHide: true }, (error, stdout, stderr) => {
      if (error) { reject(new Error(`git ${args.join(' ')} failed: ${(stderr || error.message).trim()}`)); } else { resolve(stdout); }
    });
  });
}

async function exists(path: string): Promise<boolean> {
  try { await fs.stat(path); return true; } catch { return false; }
}
