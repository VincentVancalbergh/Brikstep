/**
 * The merge proposal page, running inside the merge proposal editor tab.
 *
 * For every part of the design that the imported notes talk about, it shows three things side by
 * side: what the design document says now (with Keep Current), what each imported file says (with
 * Use Imported and Add Imported), and the proposed result, which the user can also type in.
 * The buttons do not change anything here: they ask the extension, which changes the proposal file,
 * saves it and sends it back. Apply at the bottom writes the proposal into the design document.
 */

import { connect, h, debounce, statusLine } from './common';
import type { MergeProposal, ProposalSection } from '../gdd/mergeProposal';
import type { MergeProposalToWebview, MergeProposalFromWebview } from '../shared/messages';

const send = connect<MergeProposalToWebview, MergeProposalFromWebview>(onMessage);
const app = document.getElementById('app')!;

const status = statusLine();
const title = h('h1', { text: 'Merge proposal' });
const intro = h('div', { class: 'hint' });
const notes = h('div');
const body = h('div');
const applyStatus = statusLine();
const applyButton = h('button', { text: 'Apply', title: 'Write the proposed values into the design document and save it',
  on: { click: () => send({ type: 'apply' }) } });
const applySummary = h('div', { class: 'hint' });
const footer = h('div', { class: 'merge-footer' }, applySummary, h('div', { class: 'toolbar' }, applyButton), applyStatus.el);
const errorBox = h('div', { class: 'status error' });

app.append(h('main', { class: 'page wide' },
  title,
  h('div', { class: 'toolbar' },
    h('button', { class: 'secondary', text: 'Open design document', on: { click: () => send({ type: 'openDocument' }) } }),
    h('span', { class: 'spacer' }),
    h('button', { class: 'secondary', text: 'Open as text', title: 'Show the proposal file as JSON', on: { click: () => send({ type: 'openAsText' }) } })),
  intro, notes, status.el, errorBox, body, footer));
errorBox.hidden = true;
send({ type: 'ready' });

/** The proposed boxes, by section key, so a state update does not disturb the box being typed in. */
const proposedBoxes = new Map<string, HTMLTextAreaElement>();

function onMessage(message: MergeProposalToWebview): void {
  if (message.type === 'status') {
    // Messages about Apply show next to the Apply button, where the user is looking.
    applyStatus.show(message.status);
    status.show(message.status?.kind === 'error' ? message.status : null);
    return;
  }
  if (message.error || !message.proposal) {
    errorBox.textContent = message.error ?? 'The proposal cannot be read.';
    errorBox.hidden = false;
    body.replaceChildren();
    footer.hidden = true;
    return;
  }
  errorBox.hidden = true;
  footer.hidden = false;
  render(message.proposal);
}

function render(proposal: MergeProposal): void {
  const applied = !!proposal.applied;
  title.textContent = `Merge proposal for ${proposal.document}`;
  intro.textContent = applied
    ? `Applied on ${new Date(proposal.applied!).toLocaleString()}. It can still be read here, but no longer changed.`
    : `Made on ${new Date(proposal.created).toLocaleString()} from ${proposal.sources.length} imported file${proposal.sources.length === 1 ? '' : 's'} (or parts of files). ` +
      'For each part, choose what the design document should say: keep yours, use or add what a file says, or type in the proposed box. ' +
      'Every change is saved in this proposal file straight away; the design document only changes when you press Apply at the bottom.';
  notes.replaceChildren(...proposal.notes.map(n => h('div', { class: 'status', text: n })));

  // Remember which box has the focus, so it can be put back after the redraw.
  const focusedKey = [...proposedBoxes.entries()].find(([, box]) => box === document.activeElement)?.[0];
  const focused = focusedKey ? proposedBoxes.get(focusedKey) : undefined;
  const selection = focused ? [focused.selectionStart, focused.selectionEnd] : undefined;
  proposedBoxes.clear();

  const groups: HTMLElement[] = [];
  let lastGroup = '';
  for (const section of proposal.sections) {
    if (section.group !== lastGroup) {
      groups.push(h('h2', { text: section.group }));
      lastGroup = section.group;
    }
    groups.push(sectionCard(proposal, section, applied, section.key === focusedKey ? focused : undefined));
  }
  if (proposal.sections.length === 0) { groups.push(h('div', { class: 'hint', text: 'The imported notes contain nothing that the design document does not say already.' })); }
  body.replaceChildren(...groups);
  if (focused && selection) { focused.focus(); focused.setSelectionRange(selection[0], selection[1]); }

  const changing = proposal.sections.filter(s => s.proposed.trim() !== s.current.trim()).length;
  applyButton.disabled = applied;
  applySummary.textContent = applied
    ? (proposal.appliedSummary && proposal.appliedSummary.length > 0 ? `Changed: ${proposal.appliedSummary.join(', ')}.` : 'Nothing needed to change.')
    : `${changing} of ${proposal.sections.length} part${proposal.sections.length === 1 ? '' : 's'} will change. Parts that keep the current value are left as the design document has them then.`;
}

/** One part of the design: current, imported and proposed, side by side. */
function sectionCard(proposal: MergeProposal, section: ProposalSection, applied: boolean, keepBox: HTMLTextAreaElement | undefined): HTMLElement {
  const disabled: Record<string, string> = applied ? { disabled: '' } : {};
  const button = (text: string, tip: string, message: MergeProposalFromWebview, active: boolean) =>
    h('button', { class: active ? 'small' : 'secondary small', text, title: tip, attrs: disabled, on: { click: () => send(message) } });

  const proposed = section.proposed.trim();
  const usesCurrent = proposed === section.current.trim();

  const current = h('div', { class: 'merge-column' },
    h('div', { class: 'merge-column-head' },
      h('strong', { text: 'Current' }),
      button('Keep Current', 'Make the proposed value what the design document says now', { type: 'keepCurrent', key: section.key }, usesCurrent)),
    section.current ? h('pre', { class: 'merge-value', text: section.current }) : h('div', { class: 'hint', text: 'Not in the design document yet.' }));

  const imported = h('div', { class: 'merge-column' },
    h('div', { class: 'merge-column-head' }, h('strong', { text: section.imported.length === 1 ? 'Imported' : `Imported (${section.imported.length} files)` })),
    ...section.imported.map((item, index) => h('div', { class: 'merge-imported' },
      h('div', { class: 'merge-column-head' },
        h('span', { class: 'hint', text: proposal.sources[item.source]?.file ?? `Source ${item.source + 1}` }),
        h('span', {},
          button('Use Imported', 'Make the proposed value exactly what this file says', { type: 'useImported', key: section.key, index }, proposed === item.value.trim()),
          ' ',
          button('Add Imported', addTip(section), { type: 'addImported', key: section.key, index }, false))),
      h('pre', { class: 'merge-value', text: item.value }))));

  // The proposed box is kept while the user types in it, so the cursor does not jump.
  const box = keepBox ?? h('textarea', { class: 'merge-proposed', attrs: { 'aria-label': `Proposed ${section.label}`, ...disabled } });
  if (!keepBox) { box.value = section.proposed; }
  box.rows = Math.min(24, Math.max(3, section.proposed.split('\n').length + 1));
  if (!keepBox) {
    box.addEventListener('input', debounce(() => send({ type: 'editProposed', key: section.key, text: box.value }), 600));
  }
  proposedBoxes.set(section.key, box);
  const state = usesCurrent ? 'keeps the current value'
    : section.imported.some(i => i.value.trim() === proposed) ? 'uses an imported value'
    : !proposed ? (section.kind === 'level' || section.kind === 'ui' || section.kind === 'entity' ? 'removes it' : 'empties it')
    : 'combined or edited';
  const result = h('div', { class: 'merge-column' },
    h('div', { class: 'merge-column-head' }, h('strong', { text: 'Proposed' }), h('span', { class: 'hint', text: state })),
    box,
    section.kind === 'list' ? h('div', { class: 'hint', text: 'One item per line.' }) : null);

  return h('section', { class: `merge-section${usesCurrent ? '' : ' changes'}` },
    h('h3', { text: section.label }),
    h('div', { class: 'merge-grid' }, current, imported, result));
}

/** What Add Imported does for this kind of part. */
function addTip(section: ProposalSection): string {
  switch (section.kind) {
    case 'list': return 'Add the items of this file that the proposed list does not have yet';
    case 'level':
    case 'ui':
    case 'entity': return 'Fill in the proposed fields that are empty, and add the list items and properties it does not have yet';
    case 'name': return 'Use this name';
    default: return 'Add this text to the proposed value as a new paragraph';
  }
}
