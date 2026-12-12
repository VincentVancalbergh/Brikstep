/**
 * Working out how to start ComfyUI from its installation folder.
 *
 * ComfyUI is installed in different ways, and each starts differently:
 *   - the Windows portable build has its own Python in "python_embeded" and ComfyUI in a "ComfyUI" subfolder,
 *   - a manual installation has main.py in the folder and usually a Python environment in "venv" or ".venv",
 *   - otherwise main.py can be run with the Python on the system path.
 * Brikstep starts ComfyUI only on this computer, on the port of the ComfyUI address in the settings.
 *
 * This file does not import VS Code, so it is unit tested.
 */

/** A program to run, with its arguments and the folder to run it in. */
export interface StartCommand {
  program: string;
  args: string[];
  cwd: string;
}

/** True when an address such as "http://127.0.0.1:8188" points at this computer itself. */
export function isLocalHost(host: string): boolean {
  try {
    return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(host).hostname);
  } catch {
    return false;
  }
}

/** The port in a ComfyUI address ("http://127.0.0.1:8188" gives "8188"). */
export function portOf(host: string): string {
  const url = new URL(host);
  return url.port || (url.protocol === 'https:' ? '443' : '80');
}

/**
 * Finds the command that starts the ComfyUI installed in `folder`, or undefined when the folder
 * does not look like a ComfyUI installation.
 * @param exists - Tells whether a file exists (passed in so tests can use a fake file system).
 * @param windows - Whether this computer runs Windows (Python lives in a different subfolder there).
 */
export function findStartCommand(folder: string, host: string, exists: (path: string) => boolean, windows: boolean): StartCommand | undefined {
  const join = (...parts: string[]) => [folder.replace(/[\\/]+$/, ''), ...parts].join(windows ? '\\' : '/');
  const port = portOf(host);

  // Windows portable build.
  const embedded = join('python_embeded', 'python.exe');
  if (windows && exists(embedded) && exists(join('ComfyUI', 'main.py'))) {
    return { program: embedded, args: ['-s', join('ComfyUI', 'main.py'), '--windows-standalone-build', '--port', port], cwd: folder };
  }

  // Manual installation: main.py in the folder, with its own Python environment if there is one.
  if (exists(join('main.py'))) {
    const environments = windows
      ? [join('venv', 'Scripts', 'python.exe'), join('.venv', 'Scripts', 'python.exe')]
      : [join('venv', 'bin', 'python'), join('.venv', 'bin', 'python')];
    const python = environments.find(exists) ?? (windows ? 'python' : 'python3');
    return { program: python, args: ['main.py', '--listen', '127.0.0.1', '--port', port], cwd: folder };
  }
  return undefined;
}
