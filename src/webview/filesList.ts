/**
 * The Files list of a detail card: the files linked to the selected UI element, level or entity,
 * such as concept images or models made before the project used Brikstep.
 *
 * Each row has a Name, a Type (a text box with suggestions: the file types the generation
 * workflows use) and a Location, with buttons to choose the file, open it, and remove the row.
 * Every change sends the whole list; choosing a file is done by the extension (a file dialog),
 * which stores the path relative to the design document.
 */

import { h, setValue, debounce } from './common';
import type { LinkedFile } from '../model/designDocument';

let listCount = 0;

export class FilesList {
  readonly el: HTMLElement;
  private readonly rows = h('div', { class: 'files' });
  private readonly typeList: HTMLDataListElement;
  private readonly listId = `file-types-${++listCount}`;
  private files: LinkedFile[] = [];
  private shownTypes = '';
  private missing: string[] = [];

  /**
   * @param save    sends the changed list for the selected item
   * @param choose  asks the extension for a file dialog for entry `index`
   * @param open    asks the extension to open a file
   */
  constructor(private readonly save: (files: LinkedFile[]) => void,
              private readonly choose: (index: number) => void,
              private readonly open: (path: string) => void) {
    this.typeList = h('datalist', { attrs: { id: this.listId } });
    this.el = h('div', {},
      h('label', { class: 'field', text: 'Files' }),
      h('div', { class: 'hint', text: 'Files made for this item, for example concept images or models you already had. Locations are relative to the design document\'s folder.' }),
      this.rows, this.typeList,
      h('div', { class: 'toolbar' },
        h('button', { class: 'secondary', text: '+ Add file', title: 'Choose a file to link to this item',
          on: { click: () => this.choose(this.files.length) } })));
  }

  /**
   * Shows the files of the selected item. Rows are only rebuilt when their number changes and the
   * user is not typing in one, so typing is never interrupted.
   */
  update(files: LinkedFile[], types: string[], missing: string[]): void {
    this.files = files.map(f => ({ ...f }));
    this.missing = missing;
    if (types.join('\n') !== this.shownTypes) {
      this.shownTypes = types.join('\n');
      this.typeList.replaceChildren(...types.map(t => h('option', { attrs: { value: t } })));
    }
    const typing = this.rows.contains(document.activeElement);
    if (this.rows.children.length !== files.length && !typing) { this.rebuild(); }
    this.fill();
  }

  /** Makes one row per file. */
  private rebuild(): void {
    this.rows.replaceChildren(...this.files.map((_, i) => this.row(i)));
  }

  /** Puts the files' values in the rows (except in a box the user is typing in). */
  private fill(): void {
    const missing = this.missing;
    [...this.rows.children].forEach((row, i) => {
      const file = this.files[i];
      if (!file) { return; }
      const [name, type, path] = row.querySelectorAll('input');
      setValue(name, file.name);
      setValue(type, file.type);
      setValue(path, file.path);
      const isMissing = !!file.path && missing.includes(file.path);
      row.classList.toggle('missing', isMissing);
      path.title = isMissing ? `Not found: ${file.path}` : file.path;
      (row.querySelector('.open') as HTMLButtonElement).disabled = !file.path || isMissing;
    });
  }

  /** One row: Name, Type and Location, with Choose, Open and Remove buttons. */
  private row(index: number): HTMLElement {
    const name = h('input', { attrs: { type: 'text', placeholder: 'Name', 'aria-label': 'File name' } });
    const type = h('input', { attrs: { type: 'text', list: this.listId, placeholder: 'Type', 'aria-label': 'File type' } });
    const path = h('input', { attrs: { type: 'text', placeholder: 'Location', spellcheck: 'false', 'aria-label': 'File location' } });
    const changed = debounce(() => {
      const file = this.files[index];
      if (!file) { return; }
      file.name = name.value.trim();
      file.type = type.value.trim();
      file.path = path.value.trim().replace(/\\/g, '/');
      this.save(this.files);
    }, 500);
    for (const input of [name, type, path]) { input.addEventListener('input', changed); }
    return h('div', { class: 'file-row' },
      name, type, path,
      h('button', { class: 'secondary', text: '…', title: 'Choose the file', on: { click: () => this.choose(index) } }),
      h('button', { class: 'secondary open', text: 'Open', title: 'Open the file in VS Code',
        on: { click: () => { const p = this.files[index]?.path; if (p) { this.open(p); } } } }),
      h('button', { class: 'link', text: '✕', title: 'Remove this file from the list (the file itself stays)',
        on: { click: () => { this.files.splice(index, 1); this.rebuild(); this.fill(); this.save(this.files); } } }));
  }
}
