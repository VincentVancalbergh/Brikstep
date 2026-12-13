/**
 * One tree of the Game Design tab. The level tree and the entity tree both use it, so they look
 * and work the same; only the detail card next to the tree differs.
 *
 * What the user can do:
 *   - click an item to select it (its detail card shows it),
 *   - click ▸ / ▾ to fold or unfold the items inside it,
 *   - drag an item onto another: dropped on the top part of a row it goes before that item, on the
 *     bottom part after it, and in the middle inside it; dropped on the zone below the tree it goes
 *     to the end of the top level,
 *   - use the buttons of the detail card (from treeButtons) to move it up, down, out of its parent
 *     or into the item above it, without dragging.
 * The tree itself never changes the document: it sends a 'moveTreeItem' message and is redrawn
 * with the new document.
 */

import { h } from './common';
import type { TreeName, DropPosition, GameDesignFromWebview } from '../shared/messages';

/** What the tree needs to know about an item. */
export interface TreeViewItem {
  id: string;
  name: string;
  parentId?: string;
  /** A short grey note after the name, such as the kind of level or the visual type of an entity. */
  note?: string;
}

/** The item being dragged, in either tree; only drops in the same tree are accepted. */
let dragged: { tree: TreeName; id: string } | undefined;

export class TreeView {
  readonly el = h('div');
  private items: TreeViewItem[] = [];
  /** Items whose children are folded away. */
  private folded = new Set<string>();
  selectedId: string | undefined;
  /** IDs seen in the last redraw, to select an item that was just added. */
  private knownIds: Set<string> | undefined;
  private selectNextNew = false;
  /** True from the redraw that selected a just-added item until takeJustAdded() is called. */
  private justAdded = false;

  constructor(private readonly tree: TreeName, private readonly emptyText: string,
              private readonly send: (message: GameDesignFromWebview) => void,
              private readonly onSelect: () => void) {}

  /** Redraws the tree with new items. */
  render(items: TreeViewItem[]): void {
    // The selected item got a new ID (changed by hand, or made from its new name): exactly one ID
    // disappeared and one appeared, so select the new one, and keep it unfolded or folded.
    if (this.selectedId && this.knownIds && !items.some(i => i.id === this.selectedId)) {
      const gone = [...this.knownIds].filter(id => !items.some(i => i.id === id));
      const appeared = items.filter(i => !this.knownIds!.has(i.id));
      if (gone.length === 1 && gone[0] === this.selectedId && appeared.length === 1) {
        if (this.folded.delete(this.selectedId)) { this.folded.add(appeared[0].id); }
        this.selectedId = appeared[0].id;
        this.knownIds.add(appeared[0].id);
      }
    }
    // An item that was just added with the Add button or "Add inside" gets selected.
    if (this.selectNextNew && this.knownIds) {
      const added = items.find(i => !this.knownIds!.has(i.id));
      if (added) {
        this.selectedId = added.id;
        this.selectNextNew = false;
        this.justAdded = true;
        // Unfold its parents so it can be seen.
        for (let p = added.parentId; p; p = items.find(i => i.id === p)?.parentId) { this.folded.delete(p); }
      }
    }
    this.knownIds = new Set(items.map(i => i.id));
    this.items = items;
    if (items.length === 0) {
      this.el.replaceChildren(h('div', { class: 'hint', text: this.emptyText }));
      return;
    }
    const end = h('div', { class: 'drop-zone', text: 'Drop here to move to the end of the top level' });
    this.dropTarget(end, () => ({ targetId: undefined, position: 'after' }));
    this.el.replaceChildren(h('ul', { class: 'tree root', attrs: { role: 'tree' } }, ...this.children(undefined).map(i => this.node(i))), end);
  }

  /** Call before sending an add message: the next new item that appears gets selected. */
  expectNewItem(): void {
    this.selectNextNew = true;
  }

  /**
   * True once after the redraw that selected a just-added item, so the page can put the cursor in
   * the item's Name field and the user can name it straight away.
   */
  takeJustAdded(): boolean {
    const added = this.justAdded;
    this.justAdded = false;
    return added;
  }

  private children(parentId: string | undefined): TreeViewItem[] {
    return this.items.filter(i => i.parentId === parentId);
  }

  private node(item: TreeViewItem): HTMLElement {
    const children = this.children(item.id);
    const isFolded = this.folded.has(item.id);
    const toggle = children.length > 0
      ? h('button', { class: 'link fold', text: isFolded ? '▸' : '▾', title: isFolded ? `Show the ${children.length} items inside` : 'Hide the items inside',
          on: { click: () => { if (isFolded) { this.folded.delete(item.id); } else { this.folded.add(item.id); } this.render(this.items); } } })
      : h('span', { class: 'fold' });
    const row = h('div', { class: `node${item.id === this.selectedId ? ' selected' : ''}`, attrs: { draggable: 'true', role: 'treeitem' } },
      toggle,
      h('span', { class: 'name', text: item.name || '(no name)', on: { click: () => this.select(item.id) } }),
      item.note ? h('span', { class: 'hint', text: item.note }) : null,
      isFolded ? h('span', { class: 'hint', text: `(${countInside(this.items, item.id)})` }) : null,
    );
    row.addEventListener('dragstart', e => {
      dragged = { tree: this.tree, id: item.id };
      e.dataTransfer?.setData('text/plain', item.name);
    });
    row.addEventListener('dragend', () => { dragged = undefined; });
    this.dropTarget(row, e => {
      // Top quarter: before; bottom quarter: after; the middle: inside.
      const box = row.getBoundingClientRect();
      const y = (e.clientY - box.top) / box.height;
      return { targetId: item.id, position: y < 0.25 ? 'before' : y > 0.75 ? 'after' : 'inside' };
    });
    return h('li', {}, row,
      children.length > 0 && !isFolded ? h('ul', { class: 'tree', attrs: { role: 'group' } }, ...children.map(c => this.node(c))) : null);
  }

  select(id: string | undefined): void {
    this.selectedId = id;
    this.render(this.items);
    this.onSelect();
  }

  /** Lets items of this tree be dropped on `el`; `where` says where the drop puts them. */
  private dropTarget(el: HTMLElement, where: (e: DragEvent) => { targetId: string | undefined; position: DropPosition }): void {
    const clear = () => el.classList.remove('drop-before', 'drop-after', 'drop-inside', 'drop-target');
    el.addEventListener('dragover', e => {
      if (!dragged || dragged.tree !== this.tree) { return; }
      e.preventDefault();   // allows the drop
      const { targetId, position } = where(e);
      clear();
      if (targetId === dragged.id || (targetId && this.isInside(targetId, dragged.id))) { return; }
      el.classList.add(targetId ? `drop-${position}` : 'drop-target');
    });
    el.addEventListener('dragleave', clear);
    el.addEventListener('drop', e => {
      e.preventDefault();
      clear();
      if (!dragged || dragged.tree !== this.tree) { return; }
      const { targetId, position } = where(e);
      const id = dragged.id;
      dragged = undefined;
      // An item cannot go next to or into itself or anything inside it.
      if (targetId === id || (targetId && this.isInside(targetId, id))) { return; }
      this.send({ type: 'moveTreeItem', tree: this.tree, id, targetId, position });
    });
  }

  /** True when `id` is somewhere inside `ancestorId`. */
  private isInside(id: string, ancestorId: string): boolean {
    for (let p = this.items.find(i => i.id === id)?.parentId; p; p = this.items.find(i => i.id === p)?.parentId) {
      if (p === ancestorId) { return true; }
    }
    return false;
  }

  /**
   * The buttons of the detail card that move the selected item: up and down among the items next
   * to it, out of its parent, and into the item above it. Disabled where the move is not possible.
   */
  moveButtons(): HTMLElement {
    const item = this.items.find(i => i.id === this.selectedId);
    const siblings = item ? this.children(item.parentId) : [];
    const index = item ? siblings.indexOf(item) : -1;
    const before = siblings[index - 1];
    const after = siblings[index + 1];
    const button = (text: string, title: string, enabled: boolean, targetId: string | undefined, position: DropPosition) =>
      h('button', { class: 'secondary', text, title, attrs: enabled ? {} : { disabled: '' },
        on: { click: () => { if (item) { this.send({ type: 'moveTreeItem', tree: this.tree, id: item.id, targetId, position }); } } } });
    return h('div', { class: 'toolbar' },
      button('↑ Up', 'Move it above the item before it', !!before, before?.id, 'before'),
      button('↓ Down', 'Move it below the item after it', !!after, after?.id, 'after'),
      button('← Out', 'Move it out of the item it is in, to just after that item', !!item?.parentId, item?.parentId, 'after'),
      button('→ In', 'Move it inside the item above it, as its last item', !!before, before?.id, 'inside'),
    );
  }
}

/** How many items are inside an item, at any depth. */
function countInside(items: TreeViewItem[], id: string): number {
  const children = items.filter(i => i.parentId === id);
  return children.reduce((n, c) => n + 1 + countInside(items, c.id), 0);
}
