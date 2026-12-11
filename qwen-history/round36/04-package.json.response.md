### FILE: package.json
```json
{
  "name": "brikstep",
  "publisher": "local",
  "version": "0.1.0",
  "engines": {
    "vscode": "^1.90.0"
  },
  "main": "./out/extension.js",
  "activationEvents": [
    "onView:brikstep.gameDesign",
    "onView:brikstep.entityPipeline",
    "onCommand:brikstep.new",
    "onCommand:brikstep.open",
    "onCommand:brikstep.save",
    "onCommand:brikstep.exportMarkdown",
    "onCommand:brikstep.preset"
  ],
  "contributes": {
    "viewsContainers": {
      "activitybar": [
        {
          "id": "brikstep",
          "title": "Brikstep",
          "icon": "media/brikstep.svg"
        }
      ]
    },
    "views": {
      "brikstep": [
        {
          "id": "brikstep.gameDesign",
          "name": "Game Design",
          "type": "webview"
        },
        {
          "id": "brikstep.entityPipeline",
          "name": "3D Entity Pipeline",
          "type": "webview"
        }
      ]
    },
    "commands": [
      {
        "command": "brikstep.new",
        "title": "New Design Document",
        "category": "Brikstep"
      },
      {
        "command": "brikstep.open",
        "title": "Open Design Document",
        "category": "Brikstep"
      },
      {
        "command": "brikstep.save",
        "title": "Save Design Document",
        "category": "Brikstep"
      },
      {
        "command": "brikstep.exportMarkdown",
        "title": "Export as Markdown",
        "category": "Brikstep"
      },
      {
        "command": "brikstep.preset",
        "title": "Select Preset",
        "category": "Brikstep"
      }
    ],
    "configuration": {
      "title": "Brikstep",
      "properties": {
        "brikstep.ollamaHost": {
          "type": "string",
          "default": "http://localhost:11434",
          "description": "Address of the Ollama server used for local models. Can be another machine on your network."
        },
        "brikstep.comfyuiHost": {
          "type": "string",
          "default": "http://127.0.0.1:8188",
          "description": "Address of the ComfyUI server used to generate images (concept art)."
        },
        "brikstep.operations": {
          "type": "object",
          "default": {},
          "description": "Which provider and model runs each AI operation. Edit it from the AI models section of the Brikstep sidebar."
        }
      }
    }
  },
  "devDependencies": {
    "typescript": "^5.4.0",
    "@types/node": "^20.0.0",
    "@types/vscode": "^1.90.0"
  },
  "scripts": {
    "build": "tsc -p ./",
    "test": "tsc -p ./ && node --test \"out/test/**/*.test.js\""
  }
}
```

<!-- done: tokens=735 seconds=84 -->
