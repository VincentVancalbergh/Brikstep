/**
 * Web requests to Ollama and ComfyUI.
 *
 * Inside VS Code, the normal `fetch` is not Node's own: VS Code replaces it with a version that
 * also handles company proxies and certificates. That version can get stuck: it then never answers,
 * not even when the time limit given to it has passed, and every AI step waits forever.
 *
 * Ollama and ComfyUI run on this computer or the local network, where no proxy is needed. So
 * Brikstep uses Node's own fetch, which VS Code keeps under the name __vscodeOriginalFetch. That
 * name is not an official part of VS Code, so when it is missing (a later version, or the unit
 * tests) the normal fetch is used.
 *
 * This file does not import VS Code, so it is unit tested.
 */

type Fetch = typeof globalThis.fetch;

/**
 * Works like `fetch`. In addition, when options.signal (a time limit or a Cancel button) goes off
 * before the answer starts, this stops waiting even if the fetch underneath ignores the signal.
 */
export async function localFetch(url: string, options: RequestInit = {}): Promise<Response> {
  // Looked up on every call, because VS Code may set it after this file is loaded.
  const nodeFetch = (globalThis as { __vscodeOriginalFetch?: Fetch }).__vscodeOriginalFetch ?? globalThis.fetch;
  const signal = options.signal;
  if (!signal) { return nodeFetch(url, options); }

  let onAbort: () => void = () => undefined;
  const aborted = new Promise<never>((_resolve, reject) => {
    onAbort = () => reject(signal.reason);
    if (signal.aborted) { onAbort(); } else { signal.addEventListener('abort', onAbort, { once: true }); }
  });
  try {
    return await Promise.race([nodeFetch(url, options), aborted]);
  } finally {
    signal.removeEventListener('abort', onAbort);
  }
}
