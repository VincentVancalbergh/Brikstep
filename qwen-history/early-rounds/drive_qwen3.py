"""Round 3: Qwen builds Brikstep as a VS Code extension (TypeScript), from the current README.

Step 0: ASSUMPTIONS.md. Then one file at a time. Then npm install, build and tests, with up to
MAX_FIX_ROUNDS fix rounds where failing output goes back to Qwen. Nothing is committed.
"""
import json
import os
import re
import subprocess
import sys
import urllib.request

REPO = "C:/Apps/Brikstep"
OLLAMA = "http://127.0.0.1:11434/api/generate"
MODEL = "qwen2.5-coder:14b"
MAX_FIX_ROUNDS = 3
LOG = open(os.environ["TEMP"].replace("\\", "/") + "/claude/s/624169267489/scratchpad/drive3.log", "a", encoding="utf-8")


def log(msg):
    LOG.write(msg + "\n")
    LOG.flush()


def generate(prompt, max_tokens):
    body = json.dumps({
        "model": MODEL,
        "prompt": prompt,
        "stream": False,
        "options": {"num_ctx": 24576, "num_predict": max_tokens, "temperature": 0.2},
    }).encode("utf-8")
    req = urllib.request.Request(OLLAMA, data=body, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=None) as resp:
        d = json.loads(resp.read())
    log(f"  tokens={d.get('eval_count')} seconds={d.get('total_duration', 0) / 1e9:.0f}")
    return d["response"]


def read(rel):
    path = os.path.join(REPO, rel)
    if not os.path.exists(path):
        return None
    with open(path, encoding="utf-8") as f:
        return f.read()


def write(rel, text):
    path = os.path.join(REPO, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write(text.rstrip() + "\n")


def parse_files(text):
    out = {}
    for m in re.finditer(r"### FILE:\s*(\S+)\s*\n```[a-zA-Z0-9_-]*\n(.*?)```", text, re.S):
        out[m.group(1).strip()] = m.group(2)
    return out


FORMAT_RULES = """Output format: for each file, a line `### FILE: <path>` followed by the COMPLETE file contents
in one fenced code block. Output nothing else between files. Paths are relative to the repository root."""

PLATFORM_NOTE = """Platform decisions already made by the maker:
- Build a Visual Studio Code extension in TypeScript (the README's side bar and Primary Side Bar terms are VS Code's; the intro's
  "Visual Studio Extension" is treated as VS Code). Record this choice in ASSUMPTIONS.md.
- Target Windows first; keep paths and file handling cross-platform.
- Runtime dependencies: none beyond the VS Code API. Use Node's built-in `node:test` for tests, `fs/promises` for files, and global `fetch` for HTTP.
- Pure logic (data model, storage, export, AI operation registry) must NOT import the `vscode` module, so tests can run without VS Code.
- Only `src/extension.ts` and `src/ui/*.ts` may import `vscode`.
- package.json scripts must include: "build": "tsc -p ./", and "test": "tsc -p ./ && node --test \\"out/test/**/*.test.js\\"".
"""

SPEC_FILES = [
    ("ASSUMPTIONS.md", "Assumptions and open questions for this implementation, as described in the task. Include the platform decision above."),
    ("package.json", "Extension manifest: name brikstep, publisher local, version 0.1.0, engines vscode ^1.90.0, main ./out/extension.js, activationEvents for the new command and the view, contributes: viewsContainers (activitybar container 'brikstep' with title Brikstep) with a view that hosts the Game Design UI and the 3D Entity pipeline panels, commands for new, open, save, export Markdown, and presets. devDependencies: typescript ^5, @types/node, @types/vscode. Scripts as described in the platform decisions."),
    ("tsconfig.json", "TypeScript config: target ES2022, module commonjs, outDir out, rootDir src, strict true, sourceMap true, lib ES2022. Include src/**/*.ts."),
    ("src/model/designDocument.ts", "The design document model from the README's 'Game design section': name, pitch, core loop, design pillars (3 to 5), genre, audience, tone, perspective, controls, engine, multiplayer model (singleplayer, singleplayer prepared for multiplayer, session-based, MMO with server, other), levels (each with music and areas; areas have subareas and optional music override), entities as a tree (name, description, visual hints, animations, sound effects, mechanics, parent and children, inherit from parent), global systems, progression and economy, win/lose/save rules, story and world setting, scope and milestones. Export: createEmptyDesign(), addEntity, reParentEntity(doc, id, newParentId) that throws Error on cycles and unknown ids, and entityChain(doc, id) returning ancestors. No vscode import."),
    ("src/model/presets.ts", "The genre presets from the README (Blank, Platformer, Action RPG, Roguelike, Survival crafting, Puzzle, Infinite runner, Narrative adventure, Top-down shooter, Strategy, Idle or clicker, Multiplayer arena, MMO) as functions returning a design document with typical values. Export presetNames() and createPreset(name). No vscode import."),
    ("src/storage.ts", "Save and load a design document as JSON with schemaVersion 1. parseDesign(json) rejects unknown schema versions and malformed input with a clear Error. serializeDesign(doc). Use fs/promises for loadDesignFile(path) and saveDesignFile(path, doc). No vscode import."),
    ("src/export.ts", "exportMarkdown(doc): a Markdown design document with one section per area of the README's Game design section, in the README's order, and every section heading present even when empty. No vscode import."),
    ("src/ai/operations.ts", "The per-operation model choice from the README: an OperationRegistry mapping operation names (draft_mechanics, generate_level_description, write_store_copy, describe_entity) to a backend and model id, with a default. Backends: OllamaBackend (fetch to http://localhost:11434/api/generate by default, configurable host) and a HostedBackend placeholder that throws Error('not implemented') for Claude Code, Codex, Copilot and Gemini. No vscode import."),
    ("src/ui/panelHtml.ts", "Returns the HTML string for the sidebar webview: a Game Design form with a field for each design field, a preset selector, an entity tree with add and re-parent controls, an export button, and a model selector per AI operation. Uses postMessage to send edits to the extension and receives full state updates. Inline script only; no external resources. Export function panelHtml(nonce: string): string. No vscode import."),
    ("src/extension.ts", "VS Code entry point: activate(context) registers the sidebar WebviewViewProvider (view id brikstep.designView), the commands for new, open, save and export, and wires postMessage edits to the pure model functions. Holds the current design document in memory. deactivate() is empty. Import vscode only here."),
    ("src/test/designDocument.test.ts", "node:test tests for the model: create empty design, preset creation, entity add, re-parent, cycle rejection throws, unknown id throws, entityChain order. Import from '../model/designDocument' and '../model/presets'. Use the assert module."),
    ("src/test/storage.test.ts", "node:test tests for storage: serialize then parse round trip, unknown schemaVersion rejected, malformed JSON rejected. Import from '../storage' and '../model/designDocument'."),
    ("src/test/export.test.ts", "node:test test for exportMarkdown: the output contains every section heading from the README's Game design section. Import from '../export' and '../model/presets'."),
]


def spec_block():
    return (f"=== README (the specification) ===\n{read('README.md')}\n=== END README ===\n\n"
            f"=== ASSUMPTIONS.md (current) ===\n{read('ASSUMPTIONS.md') or '(none yet)'}\n=== END ASSUMPTIONS.md ===")


def existing(paths):
    parts = []
    for p in paths:
        t = read(p)
        if t is not None:
            parts.append(f"=== CURRENT {p} ===\n{t}\n=== END {p} ===")
    return "\n\n".join(parts)


DEPENDS = {
    "src/model/presets.ts": ["src/model/designDocument.ts"],
    "src/storage.ts": ["src/model/designDocument.ts"],
    "src/export.ts": ["src/model/designDocument.ts"],
    "src/ui/panelHtml.ts": ["src/model/designDocument.ts"],
    "src/extension.ts": ["src/model/designDocument.ts", "src/model/presets.ts", "src/storage.ts", "src/export.ts", "src/ui/panelHtml.ts", "src/ai/operations.ts"],
    "src/test/designDocument.test.ts": ["src/model/designDocument.ts", "src/model/presets.ts"],
    "src/test/storage.test.ts": ["src/model/designDocument.ts", "src/storage.ts"],
    "src/test/export.test.ts": ["src/model/designDocument.ts", "src/model/presets.ts", "src/export.ts"],
}


def produce(rel, purpose, assumptions_text):
    if rel == "ASSUMPTIONS.md":
        prompt = f"""You are the lead engineer starting the first implementation of Brikstep from the README.
The README is the only specification. Where it is silent or ambiguous, decide and record it.

{PLATFORM_NOTE}

Write ASSUMPTIONS.md with sections: "Scope of this first implementation", "Technology choices", "Assumptions" (numbered: the assumption, why, what the maker should check), and "Open questions for the maker". Be concrete.

=== README ===
{read('README.md')}
=== END README ===

{FORMAT_RULES}
"""
        return parse_files(generate(prompt, max_tokens=3000))

    prompt = f"""You are implementing Brikstep, a VS Code extension in TypeScript. Follow the README and ASSUMPTIONS.md.
{PLATFORM_NOTE}
Write exactly one file: {rel}
Purpose: {purpose}

{FORMAT_RULES}

{spec_block()}

{existing(DEPENDS.get(rel, []))}
"""
    return parse_files(generate(prompt, max_tokens=8192 if rel == "src/ui/panelHtml.ts" else 4096))


def sh(cmd, timeout):
    p = subprocess.run(cmd, cwd=REPO, shell=True, capture_output=True, text=True, timeout=timeout)
    return p.returncode, p.stdout + p.stderr


def install_and_test():
    code, out = sh("npm install --no-audit --no-fund", 900)
    if code != 0:
        return code, "npm install failed\n" + out
    return sh("npm test", 600)


def paths_from_output(output):
    found = set()
    for m in re.finditer(r"((?:src|out)/[\w/.-]+\.(?:ts|js))", output):
        p = m.group(1)
        if p.startswith("out/"):
            p = "src/" + p[len("out/"):].replace(".js", ".ts")
        found.add(p)
    return sorted(found)


def fix(output, failing):
    prompt = f"""You are implementing Brikstep, a VS Code extension in TypeScript. Follow the README and ASSUMPTIONS.md.
{PLATFORM_NOTE}

{spec_block()}

{existing(failing)}

=== BUILD AND TEST OUTPUT (npm test) ===
{output[-6000:]}
=== END OUTPUT ===

The build or tests fail. Fix the code so `npm test` passes. Keep the README requirements. If a test is wrong against the README, fix the test.
Output only the files you change, complete.

{FORMAT_RULES}
"""
    return parse_files(generate(prompt, max_tokens=8192))


def main():
    log("round 3: VS Code extension build")
    assumptions = None
    for rel, purpose in SPEC_FILES:
        log(f"file: {rel}")
        files = produce(rel, purpose, assumptions)
        if rel in files:
            write(rel, files[rel])
            log(f"  wrote {rel}")
        else:
            # Model returned the requested file under another path or with extra text.
            if len(files) == 1:
                path, text = next(iter(files.items()))
                write(rel, text)
                log(f"  wrote {rel} (model used path {path})")
            else:
                log(f"  no parseable output for {rel}; files returned: {list(files)}")
        if rel == "ASSUMPTIONS.md":
            assumptions = read(rel)

    for round_no in range(1, MAX_FIX_ROUNDS + 1):
        code, out = install_and_test()
        log(f"test round {round_no}: exit={code}")
        log(out[-1200:])
        if code == 0:
            log("all tests pass")
            break
        failing = [p for p in paths_from_output(out) if read(p) is not None]
        fixed = fix(out, failing)
        if not fixed:
            log("fix round returned no parseable files; stopping")
            break
        for path, text in fixed.items():
            write(path, text)
            log(f"  fixed {path}")
    else:
        log("reached MAX_FIX_ROUNDS")

    code, out = install_and_test()
    log(f"final: exit={code}")
    log(out[-1500:])
    log("done")
    return 0


if __name__ == "__main__":
    sys.exit(main())
