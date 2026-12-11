"""Round 2: Qwen retools Brikstep for the UI requirement, then runs the tests and fixes failures.

Each step asks Qwen for complete file contents. Tests are run by this script (not by Qwen);
failing output is sent back to Qwen for up to MAX_FIX_ROUNDS rounds.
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
LOG_PATH = os.environ["TEMP"].replace("\\", "/") + "/claude/s/624169267489/scratchpad/drive2.log"
LOG = open(LOG_PATH, "a", encoding="utf-8")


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
    """Parse '### FILE: path' headers followed by one fenced block each."""
    out = {}
    for m in re.finditer(r"### FILE:\s*(\S+)\s*\n```[a-zA-Z0-9_-]*\n(.*?)```", text, re.S):
        out[m.group(1).strip()] = m.group(2)
    return out


FORMAT_RULES = """Output format: for every file you change, write a line `### FILE: <path>` followed by the COMPLETE
file contents in one fenced code block. Output nothing else. Use only the standard library at runtime,
except pytest in tests. Do not use any framework that is not in the standard library."""


def spec_block():
    return f"=== README ===\n{read('README.md')}\n=== END README ===\n\n=== ASSUMPTIONS.md (current) ===\n{read('ASSUMPTIONS.md')}\n=== END ASSUMPTIONS.md ==="


def current_files(paths):
    parts = []
    for p in paths:
        t = read(p)
        if t is not None:
            parts.append(f"=== CURRENT {p} ===\n{t}\n=== END {p} ===")
    return "\n\n".join(parts)


RETOOL_TASK = """The README now requires a graphical user interface for the maker (see the "User interface" section).
Your job is to retool the existing implementation so the app has a UI, and to fix the existing model gaps.

Make these changes:
1. ASSUMPTIONS.md: keep every existing assumption, add a section "Revision 2: user interface" that records every UI decision you made
   (form of UI, how it is started, how the user opens and saves documents, how AI operations are configured, and any model change you made).
2. src/brikstep/models.py: add the missing Entity.re_parent(entity, new_parent) method the tests call. It must reject cycles with an AssertionError.
3. src/brikstep/ui.py: the graphical UI. Choose one approach that needs no third-party packages, and document it in ASSUMPTIONS.md.
   It must let the user create from a preset, edit every section of the design document, manage levels and entities (including the entity tree),
   choose the model per AI operation, save and open JSON files, and export Markdown.
4. src/brikstep/__main__.py: `python -m brikstep` starts the UI.
5. tests/test_ui.py: tests that exercise the UI logic (not a live window): at least preset loading into the UI state, editing a field, and export.
6. pyproject.toml: keep the `brikstep` console script; remove the `--cov` addopts because pytest-cov is not a required dependency.

Only output files that changed."""


def retool(files_written):
    prompt = f"""You are the lead engineer continuing the Brikstep project. Python 3.12.

{spec_block()}

{current_files(["src/brikstep/models.py", "src/brikstep/presets.py", "src/brikstep/storage.py", "src/brikstep/export.py", "src/brikstep/cli.py", "tests/test_models.py"])}

{RETOOL_TASK}

{FORMAT_RULES}
"""
    return parse_files(generate(prompt, max_tokens=12000))


def run_tests():
    env = dict(os.environ, PYTHONPATH="src")
    proc = subprocess.run([sys.executable, "-m", "pytest", "-q", "-p", "no:cacheprovider"],
                          cwd=REPO, env=env, capture_output=True, text=True, timeout=600)
    return proc.returncode, proc.stdout + proc.stderr


def fix(output, failing_paths):
    prompt = f"""You are the lead engineer continuing the Brikstep project. Python 3.12.

{spec_block()}

{current_files(sorted(set(failing_paths)))}

=== TEST RUN OUTPUT (pytest) ===
{output[-6000:]}
=== END TEST RUN OUTPUT ===

The tests above fail. Fix the implementation (or the test, if the test itself is wrong against the README) so that all tests pass.
Keep the README requirements intact.

{FORMAT_RULES}
"""
    return parse_files(generate(prompt, max_tokens=12000))


def paths_from_output(output):
    found = set(re.findall(r"((?:src/)?brikstep/[A-Za-z_]+\.py|tests/[A-Za-z_]+\.py)", output))
    return [p if p.startswith(("src/", "tests/")) else "src/" + p for p in found]


def main():
    log("retool: assumptions, UI, model gap")
    written = retool({})
    if not written:
        log("retool produced no parseable files")
        return 1
    for path, text in written.items():
        write(path, text)
        log(f"  wrote {path}")

    for round_no in range(1, MAX_FIX_ROUNDS + 1):
        code, output = run_tests()
        log(f"tests round {round_no}: exit={code}")
        if code == 0:
            log("all tests pass")
            break
        log(output[-1500:])
        failing = [p for p in paths_from_output(output) if read(p) is not None]
        if not failing:
            failing = ["src/brikstep/models.py", "src/brikstep/ui.py"]
        fixed = fix(output, failing)
        for path, text in fixed.items():
            write(path, text)
            log(f"  fixed {path}")
        if not fixed:
            log("fix round produced no parseable files; stopping")
            break
    else:
        log("reached MAX_FIX_ROUNDS")

    code, output = run_tests()
    log(f"final tests: exit={code}")
    log(output[-1500:])
    log("done")
    return 0


if __name__ == "__main__":
    sys.exit(main())
