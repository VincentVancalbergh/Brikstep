### FILE: src/ui/pipelineHtml.ts

```typescript
/**
 * This file returns the HTML for the '3D Entity Pipeline' sidebar webview in the Brikstep VS Code extension.
 * A webview is a sandboxed iframe that allows the extension to render custom HTML content.
 * The webview communicates with the extension using the postMessage API in both directions.
 * The script part of the webview is built using document.createElement to avoid conflicts with the outer TypeScript template string.
 * Elements are created using document.createElement to prevent XSS vulnerabilities.
 */

export function pipelineHtml(nonce: string): string {
  return `
    <!DOCTYPE html>
    <html lang="en">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">
        <title>Brikstep 3D Entity Pipeline</title>
        <style>
            body {
                font-family: var(--vscode-font-family);
                margin: 0;
                padding: 0;
                display: flex;
                flex-direction: column;
                height: 100vh;
                background-color: var(--vscode-background);
                color: var(--vscode-foreground);
            }
            .container {
                display: flex;
                flex: 1;
            }
            .sidebar {
                width: 300px;
                background-color: var(--vscode-sideBar-background);
                padding: 10px;
                overflow-y: auto;
            }
            .main-content {
                flex: 1;
                padding: 10px;
            }
            .form-group {
                margin-bottom: 10px;
            }
            label {
                display: block;
                margin-bottom: 5px;
                color: var(--vscode-input-placeholderForeground);
            }
            select, input, button {
                width: 100%;
                padding: 8px;
                box-sizing: border-box;
                background-color: var(--vscode-input-background);
                color: var(--vscode-input-foreground);
                border: 1px solid var(--vscode-input-border);
            }
            button {
                padding: 10px 15px;
                background-color: var(--vscode-button-background);
                color: var(--vscode-button-foreground);
                border: none;
                cursor: pointer;
            }
            button:hover {
                background-color: var(--vscode-button-backgroundHover);
            }
            .current {
                font-weight: bold;
                border-left: 4px solid var(--vscode-editorOverviewRulerErrorForeground);
            }
            .done {
                text-decoration: line-through;
                color: var(--vscode-textLink-foreground);
            }
            .chosen {
                background-color: var(--vscode-listHighlightBackground);
                color: var(--vscode-listHighlightForeground);
            }
            .error {
                color: var(--vscode-errorForeground);
                margin-top: 10px;
            }
        </style>
    </head>
    <body>
        <div class="container">
            <div class="sidebar">
                <h2>3D Entity Pipeline</h2>
                <p>Take an entity from a written description to a rigged 3D model, one step at a time.</p>

                <!-- Entity Selection -->
                <div class="form-group">
                    <label for="entitySelect">Entity:</label>
                    <select id="entitySelect"></select>
                </div>

                <!-- Steps -->
                <ol id="steps"></ol>

                <!-- Step Panel -->
                <div id="stepPanel">
                    <h3 id="stepLabel"></h3>
                    <p id="stepDescription"></p>
                    <div id="stepActions"></div>
                </div>

                <!-- Options -->
                <ul id="options"></ul>

                <!-- Navigation -->
                <div class="form-group">
                    <button id="backButton">Back</button>
                    <button id="nextButton">Next</button>
                </div>

                <!-- Error Message -->
                <div id="error" class="error"></div>
            </div>
            <div class="main-content">
                <!-- Placeholder for future content -->
            </div>
        </div>
        <script nonce="${nonce}">
            // Acquire the VS Code API to communicate with the extension
            const vscode = acquireVsCodeApi();

            // State
            let state = {
                entities: [],
                selectedEntityId: null,
                pipeline: null,
                steps: [],
                busy: false,
                error: null
            };

            // Wire static inputs
            function wireStaticInputs() {
                const entitySelect = document.getElementById('entitySelect');
                entitySelect.addEventListener('change', (event) => {
                    const entityId = event.target.value;
                    vscode.postMessage({ command: 'pipelineSelectEntity', entityId });
                });

                document.getElementById('backButton').addEventListener('click', () => {
                    vscode.postMessage({ command: 'pipelineBack' });
                });

                document.getElementById('nextButton').addEventListener('click', () => {
                    vscode.postMessage({ command: 'pipelineNext' });
                });
            }

            // Render entities
            function renderEntities(entities) {
                const entitySelect = document.getElementById('entitySelect');
                entitySelect.innerHTML = '';
                entities.forEach(entity => {
                    const option = document.createElement('option');
                    option.value = entity.id;
                    option.textContent = entity.name;
                    entitySelect.appendChild(option);
                });
            }

            // Render steps
            function renderSteps(steps, currentStep) {
                const stepsContainer = document.getElementById('steps');
                stepsContainer.innerHTML = '';
                steps.forEach(step => {
                    const li = document.createElement('li');
                    li.textContent = step.label;
                    if (step.id === currentStep) {
                        li.classList.add('current');
                    } else if (step.id < currentStep) {
                        li.classList.add('done');
                    }
                    stepsContainer.appendChild(li);
                });
            }

            // Render step panel
            function renderStepPanel(step, busy) {
                const stepLabel = document.getElementById('stepLabel');
                const stepDescription = document.getElementById('stepDescription');
                const stepActions = document.getElementById('stepActions');
                stepActions.innerHTML = '';

                stepLabel.textContent = step.label;
                stepDescription.textContent = step.description;

                if (step.id === 'prompt') {
                    const generateButton = document.createElement('button');
                    generateButton.textContent = busy ? 'Generating...' : 'Generate prompt';
                    generateButton.disabled = busy;
                    generateButton.addEventListener('click', () => {
                        vscode.postMessage({ command: 'pipelineGeneratePrompt' });
                    });
                    stepActions.appendChild(generateButton);
                } else {
                    const note = document.createElement('p');
                    note.textContent = 'This step is not available yet.';
                    stepActions.appendChild(note);
                }
            }

            // Render options
            function renderOptions(options, chosenOptionId) {
                const optionsContainer = document.getElementById('options');
                optionsContainer.innerHTML = '';
                options.forEach(option => {
                    const li = document.createElement('li');
                    const pre = document.createElement('pre');
                    pre.style.whiteSpace = 'pre-wrap';
                    pre.textContent = option.value;
                    li.appendChild(pre);

                    const chooseButton = document.createElement('button');
                    chooseButton.textContent = chosenOptionId === option.id ? 'Chosen' : 'Choose';
                    chooseButton.disabled = chosenOptionId === option.id;
                    chooseButton.addEventListener('click', () => {
                        vscode.postMessage({ command: 'pipelineChoose', optionId: option.id });
                    });
                    li.appendChild(chooseButton);

                    if (chosenOptionId === option.id) {
                        li.classList.add('chosen');
                    }

                    optionsContainer.appendChild(li);
                });
            }

            // Apply state
            function applyState(newState) {
                state = newState;

                if (state.entities.length === 0) {
                    document.getElementById('entitySelect').style.display = 'none';
                    document.getElementById('steps').style.display = 'none';
                    document.getElementById('stepPanel').style.display = 'none';
                    document.getElementById('options').style.display = 'none';
                    document.getElementById('backButton').style.display = 'none';
                    document.getElementById('nextButton').style.display = 'none';
                    document.getElementById('error').textContent = 'Add an entity in the Game Design view first.';
                    return;
                }

                document.getElementById('entitySelect').style.display = '';
                document.getElementById('steps').style.display = '';
                document.getElementById('stepPanel').style.display = '';
                document.getElementById('options').style.display = '';
                document.getElementById('backButton').style.display = '';
                document.getElementById('nextButton').style.display = '';
                document.getElementById('error').textContent = '';

                renderEntities(state.entities);
                if (state.selectedEntityId) {
                    const selectedEntity = state.entities.find(e => e.id === state.selectedEntityId);
                    if (selectedEntity) {
                        document.getElementById('entitySelect').value = selectedEntity.id;
                    }
                }

                if (state.pipeline) {
                    renderSteps(state.steps, state.pipeline.currentStep);
                    const currentStep = state.steps.find(step => step.id === state.pipeline.currentStep);
                    if (currentStep) {
                        renderStepPanel(currentStep, state.busy);
                    }

                    const currentOptions = state.pipeline.options[state.pipeline.currentStep] || [];
                    renderOptions(currentOptions, state.pipeline.chosen[state.pipeline.currentStep]);
                }

                if (state.error) {
                    document.getElementById('error').textContent = state.error;
                }
            }

            // Message listener for updates from the extension
            window.addEventListener('message', (event) => {
                const message = event.data;
                if (message.type === 'pipelineState') {
                    applyState(message);
                }
            });

            // Wire static inputs and send ready message
            wireStaticInputs();
            vscode.postMessage({ command: 'pipelineReady' });
        </script>
    </body>
    </html>
  `;
}
```

<!-- done: tokens=2103 seconds=445 -->
