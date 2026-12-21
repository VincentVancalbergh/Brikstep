/**
 * The AI models page, running inside the AI models tab: which model runs each AI operation, and
 * where (Ollama, a hosted provider, Claude Code, or ComfyUI for images and 3D models).
 *
 * These choices are VS Code settings (brikstep.operations and brikstep.imageOperations), not part
 * of the design document, so they have their own tab. A change is saved in the settings at once.
 * The extension sends the whole state ('state') after every change; the page redraws from it.
 */

import { connect, h, statusLine } from './common';
import type { AiModelsToWebview, AiModelsFromWebview, AiState } from '../shared/messages';

const send = connect<AiModelsToWebview, AiModelsFromWebview>(onMessage);
const app = document.getElementById('app')!;
const status = statusLine();

const aiRows = h('div');
const aiNote = h('div', { class: 'hint' });
const aiSavedIn = h('div', { class: 'hint' });
const imageRows = h('div');
const imageNote = h('div', { class: 'hint' });
const startComfyButton = h('button', { class: 'link', text: 'Start ComfyUI', on: { click: () => send({ type: 'startComfyUi' }) } });
// A disabled button does not show its tooltip in every browser, so the tooltip sits on a wrapper.
const startComfyWrapper = h('span', {}, startComfyButton);

const form = h('div');
form.append(
  h('div', { class: 'hint', text: 'Choose which model runs each AI operation and where it runs. These are VS Code settings, not part of the design document: a change is saved straight away, without Ctrl+S.' }),
  aiSavedIn,
  h('h2', { text: 'Text models' }),
  h('div', { class: 'hint', text: 'Operations that write text run in Ollama or a hosted provider.' }),
  aiRows, aiNote,
  h('div', { class: 'toolbar' },
    h('button', { class: 'link', text: 'Open Ollama', title: "Start Ollama's app, where you can download more models",
      on: { click: () => send({ type: 'openOllama' }) } }),
    h('button', { class: 'link', text: 'Browse models', title: "Open Ollama's model library website",
      on: { click: () => send({ type: 'browseOllamaModels' }) } })),
  h('h2', { text: 'Image models' }),
  h('div', { class: 'hint', text: 'Steps that create images and 3D models run in ComfyUI, with the workflow that comes with Brikstep or one you made in ComfyUI.' }),
  imageRows, imageNote,
  h('div', { class: 'toolbar' },
    startComfyWrapper,
    h('button', { class: 'link', text: 'Open ComfyUI', title: "Open ComfyUI's web page in the browser",
      on: { click: () => send({ type: 'openComfyUi' }) } })),
  h('div', { class: 'toolbar' },
    h('button', { class: 'secondary', text: 'Refresh models', title: 'Read the lists of installed models from Ollama and ComfyUI again, and check again which Claude models your plan includes',
      on: { click: () => send({ type: 'refreshModels' }) } })),
  h('div', { class: 'hint', text: 'Downloaded a model in Ollama, or added one to ComfyUI (restart ComfyUI after adding files)? Press Refresh models to see it in the lists.' }),
  h('h2', { text: 'AI assistants' }),
  h('div', { class: 'hint', text: 'AI assistants such as Claude Code or GitHub Copilot can edit the design document and help with the workflows too. ' +
    'Skills teach them Brikstep\'s format and give them a checker that uses Brikstep\'s own parser, so their edits do not break the Game Design tab.' }),
  h('div', { class: 'toolbar' },
    h('button', { class: 'secondary', text: 'Create AI skills…', title: 'Write Agent Skills (SKILL.md folders) into this project for the assistants you choose',
      on: { click: () => send({ type: 'createSkills' }) } })),
);


app.append(h('main', { class: 'page' },
  h('h1', { text: 'AI models' }),
  status.el,
  form));
send({ type: 'ready' });

// Until the first state arrives there are no rows, so say what the page is waiting for.
aiSavedIn.textContent = 'Loading: asking Ollama, ComfyUI and Claude Code which models there are…';
setTimeout(() => {
  if (lastAi) { return; }
  aiSavedIn.textContent = 'Brikstep has not answered yet. Checking the Claude models can take up to a minute. If nothing appears after that: ' +
    'when this window was started with F5, look in the VS Code window you started it from, where the debugger may be paused (press Continue there). Otherwise, reload this window.';
}, 15000);

function onMessage(message: AiModelsToWebview): void {
  switch (message.type) {
    case 'state':
      lastAi = message.ai;
      redrawUnlessEditing();
      break;
    case 'status':
      status.show(message.status);
      break;
  }
}

/** The last state, kept to redraw once the user leaves a model name box they were typing in. */
let lastAi: AiState | undefined;

/** Redraws, unless the user is typing in a model box; then it waits until they leave it. */
function redrawUnlessEditing(): void {
  const active = document.activeElement;
  if (active instanceof HTMLInputElement && form.contains(active)) {
    active.addEventListener('blur', () => setTimeout(redrawUnlessEditing, 0), { once: true });
    return;
  }
  if (lastAi) { renderAi(lastAi); }
}


interface Choice { value: string; label: string; disabled?: boolean; title?: string }

/**
 * A dropdown of choices. The current value is always in it, even when it is not among the choices
 * (then marked with `missingNote`), so the screen never shows something other than the setting.
 */
function choiceList(choices: Choice[], current: string, missingNote: string): HTMLSelectElement {
  const all = choices.some(c => c.value === current) ? choices : [{ value: current, label: `${current} (${missingNote})` }, ...choices];
  const select = h('select', { attrs: { 'aria-label': 'Model' } },
    ...all.map(c => h('option', { text: c.label, attrs: { value: c.value, ...(c.disabled ? { disabled: '' } : {}), ...(c.title ? { title: c.title } : {}) } })));
  select.value = current;
  return select;
}

/** The model control of a text operation: a dropdown for Ollama and Claude Code, a text field for the others. */
function modelPicker(ai: AiState, provider: string, current: string): HTMLSelectElement | HTMLInputElement {
  if (provider === 'ollama') {
    return choiceList(ai.ollamaModels.map(m => ({ value: m, label: m })), current, 'not installed in Ollama');
  }
  if (provider === 'claude-code') {
    // Models the account may not use are shown greyed out, with Claude Code's reason as the tooltip.
    return choiceList(ai.claudeModels.map(m => ({
      value: m.alias,
      label: `${m.alias}${m.fullName ? ` (${m.fullName})` : ''}${m.available === false ? ' – not in your plan' : ''}`,
      disabled: m.available === false,
      title: m.reason ?? (m.available === undefined ? 'Not checked yet: press Refresh models' : undefined),
    })), current, 'unknown model');
  }
  return h('input', { attrs: { type: 'text', value: current, 'aria-label': 'Model' } });
}

function renderAi(ai: AiState): void {
  aiRows.replaceChildren(
    ...Object.keys(ai.operations).map(operation => {
      const provider = h('select', { attrs: { 'aria-label': 'Provider' } },
        ...Object.entries(ai.providerLabels).map(([value, label]) => h('option', { text: label, attrs: { value } })));
      provider.value = ai.operations[operation].provider;
      const model = modelPicker(ai, provider.value, ai.operations[operation].model);
      // Both controls send the current values of both, so the setting always matches what is on screen.
      const save = () => send({ type: 'setOperation', operation, provider: provider.value, model: model.value });
      provider.addEventListener('change', () => {
        // A model name of one provider means nothing to another, so switch to a sensible one.
        const fallback = provider.value === 'claude-code' ? (ai.claudeModels.find(m => m.available !== false)?.alias ?? 'sonnet')
          : provider.value === 'ollama' ? (ai.ollamaModels[0] ?? 'qwen2.5-coder:14b') : model.value;
        send({ type: 'setOperation', operation, provider: provider.value, model: fallback });
      });
      model.addEventListener('change', save);
      return h('div', { class: 'ai-row' }, h('span', { text: ai.operationLabels[operation] ?? operation }), provider, model);
    }),
  );
  imageRows.replaceChildren(...Object.keys(ai.imageOperations).map(operation => {
    // ComfyUI is the only place image steps can run, so the provider is shown but cannot be changed.
    const provider = h('select', { attrs: { 'aria-label': 'Provider', disabled: '' } },
      ...Object.entries(ai.imageProviderLabels).map(([value, label]) => h('option', { text: label, attrs: { value } })));
    const label = h('span', { text: ai.imageOperationLabels[operation] ?? operation });
    const info = ai.imageWorkflows[operation] ?? { builtIn: true };
    const link = (text: string, title: string, message: AiModelsFromWebview) =>
      h('button', { class: 'link', text, title, on: { click: () => send(message) } });
    const chooseLink = link(info.path ? 'Choose another workflow…' : 'Use a custom workflow…',
      'Choose a workflow you made in ComfyUI and saved with Workflow > Export (API). Brikstep fills in its marked inputs before each run.',
      { type: 'chooseImageWorkflow', operation });

    if (info.path || !info.builtIn) {
      // A custom workflow chooses its own models, so there is no model dropdown.
      const name = h('span', { class: 'workflow-name', text: info.path ? `Custom workflow: ${info.path}` : 'No workflow chosen' });
      const hint = info.problem ? h('div', { class: 'hint error-text', text: info.problem })
        : !info.path ? h('div', { class: 'hint error-text', text: 'Brikstep has no built-in workflow for this step: make one in ComfyUI, export it with Workflow > Export (API), and choose it here.' })
        : h('div', { class: 'hint', text: 'Its models are the ones chosen inside the workflow.' });
      return h('div', {},
        h('div', { class: 'ai-row' }, label, provider, name),
        hint,
        h('div', { class: 'hint' }, chooseLink, ' ',
          info.path && info.builtIn ? link('Use the built-in workflow', 'Go back to the workflow that comes with Brikstep', { type: 'useBuiltInWorkflow', operation }) : null));
    }

    const installed = ai.imageModels[operation] ?? [];
    const chosen = ai.imageOperations[operation].model;
    const model = choiceList(installed.map(file => ({ value: file, label: file })), chosen, ai.comfyReachable ? 'not installed in ComfyUI' : 'ComfyUI not reachable');
    model.addEventListener('change', () => { send({ type: 'setImageOperation', operation, model: model.value }); });
    const missing = ai.comfyReachable && !installed.includes(chosen);
    return h('div', {},
      h('div', { class: 'ai-row' }, label, provider, model),
      h('div', { class: missing ? 'hint error-text' : 'hint' },
        missing ? `Not installed in ComfyUI. Needs ${ai.imageModelHints[operation]}.` : `Needs ${ai.imageModelHints[operation]}.`,
        ' ',
        link('Open folder', 'Open the folder where ComfyUI looks for this model; add new model files there', { type: 'openComfyModelFolder', operation })),
      h('div', { class: 'hint' }, 'Built-in workflow. ', chooseLink, ' ',
        link('Save it as a starting point…', 'Save this built-in workflow as a file you can open in ComfyUI, change, and export again as your own', { type: 'saveStarterWorkflow', operation })));
  }));
  startComfyButton.disabled = !ai.comfyIsLocal;
  startComfyWrapper.title = ai.comfyIsLocal
    ? `Starts ComfyUI on this computer in a VS Code terminal named "ComfyUI", where you can read its output and stop it. ` +
      `The first time, Brikstep asks for the folder ComfyUI is installed in. ` +
      `Enabled because the ComfyUI address (${ai.comfyuiHost}) points at this computer.`
    : `Starts ComfyUI on this computer. Disabled because the ComfyUI address (${ai.comfyuiHost}) points at another computer, ` +
      `and Brikstep can only start ComfyUI on this one. To enable it, set the "brikstep.comfyuiHost" setting to an address on localhost or 127.0.0.1.`;
  imageNote.textContent = ai.comfyReachable ? '' : `ComfyUI is not reachable at ${ai.comfyuiHost}, so its installed models cannot be listed. Is it running?`;
  aiSavedIn.textContent = ai.savedIn;
  aiNote.textContent = ai.ollamaModels.length === 0 ? `No local models found at ${ai.ollamaHost}. Is Ollama running?` : '';
}
