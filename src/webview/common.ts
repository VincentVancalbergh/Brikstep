/**
 * Small helpers shared by the webview scripts. This code runs inside the webview (a browser page),
 * not in the extension, so it uses the browser's `document` and has no access to VS Code's API.
 */

import type { Status } from '../shared/messages';

/**
 * VS Code provides acquireVsCodeApi() inside every webview. It returns an object whose
 * postMessage sends a message to the extension. It may only be called once per page.
 */
declare function acquireVsCodeApi(): { postMessage(message: unknown): void };

/**
 * Connects the page to the extension: `onMessage` receives every message the extension posts,
 * and the returned `send` posts a message back. The type parameters make both directions type-checked.
 */
export function connect<FromExtension, ToExtension>(onMessage: (message: FromExtension) => void): (message: ToExtension) => void {
  const api = acquireVsCodeApi();
  window.addEventListener('message', event => onMessage(event.data as FromExtension));
  return message => api.postMessage(message);
}

/** Options for h(): CSS classes, text, HTML attributes and event handlers. */
interface ElementOptions {
  class?: string;
  text?: string;
  title?: string;
  attrs?: Record<string, string>;
  on?: Partial<{ [K in keyof HTMLElementEventMap]: (event: HTMLElementEventMap[K]) => void }>;
}

/**
 * Creates an element in one line: h('button', { text: 'Save', on: { click: save } }).
 * Children can be elements or strings. Text is always set as text (never as HTML), so names typed
 * by the user can never inject markup into the page.
 */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, options: ElementOptions = {}, ...children: (Node | string | null | undefined | false)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (options.class) { el.className = options.class; }
  if (options.text !== undefined) { el.textContent = options.text; }
  if (options.title) { el.title = options.title; }
  for (const [name, value] of Object.entries(options.attrs ?? {})) { el.setAttribute(name, value); }
  for (const [event, handler] of Object.entries(options.on ?? {})) {
    el.addEventListener(event, handler as EventListener);
  }
  for (const child of children) {
    if (child === null || child === undefined || child === false) { continue; }
    el.append(child);
  }
  return el;
}

/**
 * Updates an input's value, unless the user is typing in it right now. The extension sends the
 * whole document after every change; without this check the text being typed would jump back.
 */
export function setValue(el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string): void {
  if (document.activeElement === el) { return; }
  if (el.value !== value) { el.value = value; }
}

/** Calls fn only after the user stopped typing for `ms` milliseconds, so not every keystroke is sent. */
export function debounce<A extends unknown[]>(fn: (...args: A) => void, ms: number): (...args: A) => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return (...args: A) => {
    if (timer) { clearTimeout(timer); }
    timer = setTimeout(() => fn(...args), ms);
  };
}

/** Turns a textarea's text into a list: one item per non-empty line. */
export function linesToList(text: string): string[] {
  return text.split('\n').map(l => l.trim()).filter(l => l !== '');
}

/** Creates the status line element and a function that shows a status in it (or hides it with null). */
export function statusLine(): { el: HTMLElement; show: (status: Status | null) => void } {
  const el = h('div', { class: 'status', attrs: { role: 'status' } });
  el.hidden = true;
  return {
    el,
    show: status => {
      el.hidden = !status;
      el.className = `status ${status?.kind ?? ''}`;
      el.textContent = status?.message ?? '';
    },
  };
}
