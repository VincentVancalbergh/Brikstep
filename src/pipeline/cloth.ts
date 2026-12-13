/**
 * The "3D to cloth" workflow's logic without VS Code: where Blender usually is, the command that
 * runs Brikstep's Blender script (media/blender/cloth.py), and reading what the script printed.
 *
 * The script turns a generated 3D model of a piece of cloth (which, like every generated model,
 * has an outside and an inside surface) into a single-layer mesh with even quads, with the
 * vertices where it is attached marked as pinned. See the script itself for the steps.
 *
 * This file is also used by the tab's webview (for the choices), so it uses no Node modules.
 */

/** Which faces of the model stay (the script's <keep> argument). */
export const KEEP_CHOICES = [
  { value: 'outside', label: 'Outside', hint: 'Faces pointing away from the body, or from the model\'s vertical centre line: skirts, dresses, coats.' },
  { value: 'back', label: 'Back', hint: 'Faces pointing to the back: a cape or cloak seen from behind.' },
  { value: 'front', label: 'Front', hint: 'Faces pointing to the front: a flag, banner or apron seen from the front.' },
] as const;

/** Which vertices are pinned (the script's <pin> argument). */
export const PIN_CHOICES = [
  { value: 'body', label: 'Where it touches the body', hint: 'The vertices closest to the body model, such as a cape\'s shoulders or a skirt\'s waistband. Needs a body model.' },
  { value: 'top', label: 'Top edge', hint: 'The top band of the cloth. Use this when the cloth does not touch the body model.' },
  { value: 'none', label: 'None', hint: 'Nothing is pinned; pin it in the engine.' },
] as const;

export type KeepChoice = typeof KEEP_CHOICES[number]['value'];
export type PinChoice = typeof PIN_CHOICES[number]['value'];

/** The default number of faces of the result: enough for folds, few enough for a game. */
export const DEFAULT_CLOTH_FACES = 2000;

/** What the script reports when it is done. */
export interface ClothResult {
  faces: number;
  vertices: number;
  pinned: number;
  /** The .blend file saved next to the result. */
  blend: string;
}

/**
 * The places Blender is usually installed, best first. On Windows these are the version folders
 * under "Blender Foundation" (newest version first), which the caller lists and passes in.
 */
export function blenderCandidates(platform: string, windowsVersionFolders: string[] = [], programFiles = 'C:\\Program Files'): string[] {
  if (platform === 'win32') {
    return [...windowsVersionFolders]
      .sort((a, b) => compareVersions(versionOf(b), versionOf(a)))
      .map(folder => `${programFiles.replace(/[\\/]+$/, '')}\\Blender Foundation\\${folder}\\blender.exe`);
  }
  if (platform === 'darwin') { return ['/Applications/Blender.app/Contents/MacOS/Blender']; }
  return ['/usr/bin/blender', '/usr/local/bin/blender', '/snap/bin/blender'];
}

/** "Blender 4.3" → [4, 3]. */
function versionOf(folder: string): number[] {
  return (/(\d+(?:\.\d+)*)/.exec(folder)?.[1] ?? '0').split('.').map(Number);
}

function compareVersions(a: number[], b: number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d !== 0) { return d; }
  }
  return 0;
}

/** The arguments for Blender: run without a window, without the user's add-ons, then the script. */
export function clothArguments(script: string, input: string, output: string, faces: number, keep: KeepChoice, pin: PinChoice, body?: string): string[] {
  const args = ['--background', '--factory-startup', '--python', script, '--', input, output, String(Math.round(faces)), keep, pin];
  if (body) { args.push(body); }
  return args;
}

/**
 * Reads the script's output: its BRIKSTEP_RESULT line, or the reason it failed (its BRIKSTEP_ERROR
 * line, a Python error, or else the last lines it printed).
 */
export function readClothOutput(output: string): ClothResult | { error: string } {
  const lines = output.split(/\r?\n/);
  const result = lines.find(l => l.startsWith('BRIKSTEP_RESULT '));
  if (result) {
    try {
      return JSON.parse(result.slice('BRIKSTEP_RESULT '.length)) as ClothResult;
    } catch {
      return { error: `Blender's report could not be read: ${result}` };
    }
  }
  const error = lines.find(l => l.startsWith('BRIKSTEP_ERROR '));
  if (error) { return { error: error.slice('BRIKSTEP_ERROR '.length) }; }
  const python = lines.findIndex(l => l.startsWith('Traceback'));
  if (python >= 0) {
    const last = lines.slice(python).filter(l => l.trim()).pop();
    return { error: `The Blender script failed: ${last ?? 'unknown error'}` };
  }
  const tail = lines.filter(l => l.trim()).slice(-3).join(' ');
  return { error: `Blender stopped without a result${tail ? `: ${tail}` : ''}` };
}
