"""Drive Qwen2.5-Coder 14B (Ollama) to produce a first implementation of Brikstep.

Step 0: Qwen writes ASSUMPTIONS.md (decisions the README leaves open).
Steps 1..N: Qwen writes one source file at a time, constrained by the spec and the assumptions.
Output files are written into the repo working tree; nothing is committed.
"""
import json
import os
import re
import sys
import urllib.request

REPO = "C:/Apps/Brikstep"
OLLAMA = "http://127.0.0.1:11434/api/generate"
MODEL = "qwen2.5-coder:14b"
LOG = open(os.environ["TEMP"].replace("\\", "/") + "/claude/s/624169267489/scratchpad/drive.log", "a", encoding="utf-8")


def log(msg):
    LOG.write(msg + "\n")
    LOG.flush()


def generate(prompt, max_tokens):
    body = json.dumps({
        "model": MODEL,
        "prompt": prompt,
        "stream": False,
        "options": {"num_ctx": 16384, "num_predict": max_tokens, "temperature": 0.2},
    }).encode("utf-8")
    req = urllib.request.Request(OLLAMA, data=body, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req) as resp:
        d = json.loads(resp.read())
    log(f"  tokens={d.get('eval_count')} seconds={d.get('total_duration', 0) / 1e9:.0f}")
    return d["response"]


def read(rel):
    with open(os.path.join(REPO, rel), encoding="utf-8") as f:
        return f.read()


def write(rel, text):
    path = os.path.join(REPO, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write(text.rstrip() + "\n")


def strip_fence(text):
    m = re.search(r"```[a-zA-Z0-9_-]*\n(.*?)```", text, re.S)
    return m.group(1) if m else text


SPEC = read("README.md")

ASSUMPTIONS_PROMPT = f"""You are the lead engineer starting the first implementation of the project below.
The README is the only specification. Where it is silent, ambiguous or contradicts itself, you must decide.

Write ASSUMPTIONS.md: a markdown document with these sections:
1. "Scope of this first implementation" - what you will build now and what you will leave out.
2. "Technology choices" - Python version, dependencies (prefer the standard library), storage format, UI (prefer a terminal CLI).
3. "Assumptions" - a numbered list. Each item: the assumption, why you made it, and what the user should check.
4. "Open questions for the maker" - things a human must decide later.

Be concrete. Output only the markdown document, no preamble.

=== PROJECT README ===
{SPEC}
=== END README ===
"""

FILES = [
    ("pyproject.toml", "Packaging metadata for the brikstep package. Python 3.12+, no runtime dependencies, a console script `brikstep` pointing at brikstep.cli:main, and pytest as a dev dependency."),
    ("src/brikstep/__init__.py", "Package marker: version string and a one-line docstring."),
    ("src/brikstep/models.py", "Data model for a game design document: GameDesign with name, pitch, core loop, pillars, genre, audience, tone, perspective, controls, engine, multiplayer model (enum from the README), levels (each with music and areas, areas with optional music override), entities (tree with parent/child, inheritance of properties, visual hints, animations, sound effects, mechanics), global systems, progression and economy, win/lose/save rules, story, and scope and milestones. Include a function that validates the tree (no cycles, parent exists) and a re-parent operation for entities."),
    ("src/brikstep/presets.py", "The genre presets from the README (Blank, Platformer, Action RPG, Roguelike, Survival crafting, Puzzle, Infinite runner, Narrative adventure, Top-down shooter, Strategy, Idle or clicker, Multiplayer arena, MMO). Each preset returns a GameDesign with typical values pre-filled and fully editable."),
    ("src/brikstep/storage.py", "Save and load a GameDesign as JSON, with a schema version field. Load must reject unknown schema versions with a clear error."),
    ("src/brikstep/export.py", "Render a GameDesign as a Markdown design document with one section per area of the README, in the README's order."),
    ("src/brikstep/ai.py", "Model backend abstraction for the per-operation model choice in the README. Implement a LocalBackend that talks to an OpenAI-compatible chat endpoint (LM Studio style) on a configurable host using urllib, and a HostedBackend interface with a clear NotImplementedError placeholder for Claude Code, Codex, Copilot and Gemini. Include a registry mapping an operation name (e.g. draft_mechanics, generate_level_description, write_store_copy) to a backend and model id."),
    ("src/brikstep/cli.py", "A terminal CLI with a main() entry point (argparse): `new --preset NAME --out FILE`, `show FILE`, `export FILE --out MD`, and `presets` to list presets. Keep it small and clearly documented."),
    ("tests/test_models.py", "pytest tests for: preset creation, storage round trip, entity re-parenting, cycle rejection, and Markdown export containing every section heading."),
]

ASSUMPTIONS_TEXT = None


def implement(rel, purpose, files_so_far):
    # Only the shared data model is passed back in, to stay inside the 16k context with README and assumptions.
    shared = {p: t for p, t in files_so_far.items() if p == "src/brikstep/models.py"}
    context = "\n\n".join(f"=== EXISTING FILE {p} ===\n{t}\n=== END {p} ===" for p, t in shared.items())
    prompt = f"""You are implementing Brikstep. Python 3.12, standard library only unless the file is pyproject.toml.
Follow the README and ASSUMPTIONS.md below. If the README is silent, follow ASSUMPTIONS.md. Do not add features beyond the file's purpose.

Write exactly one file: {rel}
Purpose: {purpose}

Output format: the complete file contents inside a single fenced code block, and nothing else.

=== README ===
{SPEC}
=== END README ===

=== ASSUMPTIONS.md ===
{ASSUMPTIONS_TEXT}
=== END ASSUMPTIONS.md ===

{context}
"""
    return strip_fence(generate(prompt, max_tokens=4096))


def main():
    global ASSUMPTIONS_TEXT
    log("step 0: assumptions")
    raw = generate(ASSUMPTIONS_PROMPT, max_tokens=3000)
    ASSUMPTIONS_TEXT = strip_fence(raw) if "```" in raw else raw
    write("ASSUMPTIONS.md", ASSUMPTIONS_TEXT)
    log("  wrote ASSUMPTIONS.md")

    files = {}
    for rel, purpose in FILES:
        log(f"file: {rel}")
        text = implement(rel, purpose, files)
        files[rel] = text
        write(rel, text)
        log(f"  wrote {rel}")
    log("done")


if __name__ == "__main__":
    sys.exit(main())
