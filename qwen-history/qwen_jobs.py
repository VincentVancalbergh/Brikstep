"""Run a list of targeted edit jobs through Qwen2.5-Coder 14B (Ollama).

Usage: python qwen-history/qwen_jobs.py <jobs.json>   (run from the repository root)

Each job: {"path": "...", "instructions": "...", "context": ["other/file.ts", ...]}
For each job Qwen gets: the house rules, an API summary of every source module, the context files,
the current file (if it exists), the TypeScript errors for that file, and the instructions written by
the orchestrator. It returns complete files; the runner writes them. Tests are run afterwards by the
orchestrator, not by this script.
"""
import json
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.request

REPO = "C:/Apps/Brikstep"
OLLAMA = "http://127.0.0.1:11434/api/generate"
MODEL = "qwen2.5-coder:14b"
LOG = open(os.path.join(REPO, "qwen-history", "qwen_jobs.log"), "a", encoding="utf-8")

HOUSE_RULES = """House rules for Brikstep (a VS Code extension written in TypeScript):
- Keep every existing `export` keyword. Anything another file imports must be exported.
- Tests live in src/test/ and import siblings with paths like "../storage" and "../model/designDocument" (never "../src/...").
- Tests use only: import { describe, it, beforeEach, afterEach } from "node:test"; import * as assert from "node:assert/strict";
  Because of `import * as assert`, assert itself is not a function: never write assert(x), always assert.ok(x). Never use Jest (jest.fn, expect).
- Runtime code uses only Node built-ins and the VS Code API. Use the global fetch, never node-fetch.
- Only src/extension.ts may import "vscode".
- IMPORTS: before answering, check that every type, interface and function you use is imported at the top of
  the file from the module that exports it (see the API summary). Missing imports have been the most common error.
- COMMENTS: the maker is new to TypeScript and VS Code extensions. Start the file with a short comment that explains
  what the file is for and how it fits into the extension. Give every exported function, interface and class a
  one or two sentence comment in plain English (JSDoc /** ... */ style). Add short inline comments before any
  block whose purpose is not obvious, and explain VS Code concepts (activation, commands, webviews, view providers,
  disposables, postMessage) the first time a file uses them. Do not comment trivial lines.
- Output format: for each file, a line `### FILE: <path>` and then the COMPLETE file in one fenced code block.
  Output nothing else."""


def log(msg):
    LOG.write(time.strftime("%H:%M:%S ") + msg + "\n")
    LOG.flush()


ROUND_DIR = None   # set in main(): scratchpad/rounds/<jobs file name>/
CALL_NO = 0


def generate(prompt, max_tokens=6000, label="job"):
    """Send one prompt to Qwen. The prompt is saved to NN-<label>.prompt.md and Qwen's reply is
    streamed token by token into NN-<label>.response.md, so both can be read while it runs."""
    global CALL_NO
    CALL_NO += 1
    stem = os.path.join(ROUND_DIR, f"{CALL_NO:02d}-{label}")
    with open(stem + ".prompt.md", "w", encoding="utf-8") as f:
        f.write(prompt)
    body = json.dumps({
        "model": MODEL, "prompt": prompt, "stream": True,
        "options": {"num_ctx": 24576, "num_predict": max_tokens, "temperature": 0.1},
    }).encode("utf-8")
    req = urllib.request.Request(OLLAMA, data=body, headers={"Content-Type": "application/json"})
    parts, last = [], {}
    with open(stem + ".response.md", "w", encoding="utf-8") as out, \
            urllib.request.urlopen(req, timeout=None) as resp:
        for line in resp:
            if not line.strip():
                continue
            last = json.loads(line)
            chunk = last.get("response", "")
            parts.append(chunk)
            out.write(chunk)
            out.flush()
        out.write(f"\n\n<!-- done: tokens={last.get('eval_count')} seconds={last.get('total_duration', 0) / 1e9:.0f} -->\n")
    log(f"  tokens={last.get('eval_count')} seconds={last.get('total_duration', 0) / 1e9:.0f}  ({stem}.response.md)")
    return "".join(parts)


def read(rel):
    p = os.path.join(REPO, rel)
    if not os.path.exists(p):
        return None
    with open(p, encoding="utf-8") as f:
        return f.read()


def write(rel, text):
    p = os.path.join(REPO, rel)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "w", encoding="utf-8", newline="\n") as f:
        f.write(text.rstrip() + "\n")


def api_summary():
    """Exported signatures of every non-test module, so Qwen knows what it can import."""
    lines = []
    for root, _, files in os.walk(os.path.join(REPO, "src")):
        if os.sep + "test" in root or "/test" in root.replace("\\", "/"):
            continue
        for name in sorted(files):
            if not name.endswith(".ts"):
                continue
            rel = os.path.relpath(os.path.join(root, name), REPO).replace("\\", "/")
            sigs = [l.strip().rstrip("{").strip() for l in read(rel).splitlines() if l.startswith("export")]
            if sigs:
                lines.append(rel + ":\n  " + "\n  ".join(sigs))
    return "\n".join(lines)


def tsc_errors_for(rel):
    proc = subprocess.run("npx tsc -p ./ --noEmit", cwd=REPO, shell=True, capture_output=True, text=True)
    return "\n".join(l for l in (proc.stdout + proc.stderr).splitlines() if l.replace("\\", "/").startswith(rel))


def exported_names(source):
    """Names declared with `export` (functions, classes, interfaces, types, consts) in a TypeScript file."""
    return set(re.findall(r"^export\s+(?:async\s+)?(?:function|class|interface|type|const|let|enum)\s+(\w+)", source, re.M))


def parse(text, target):
    files = {m.group(1).strip(): m.group(2) for m in
             re.finditer(r"### FILE:\s*(\S+)\s*\n```[a-zA-Z0-9_-]*\n(.*?)```", text, re.S)}
    if not files:
        m = re.search(r"```[a-zA-Z0-9_-]*\n(.*?)```", text, re.S)
        if m:
            files = {target: m.group(1)}
    return files


def run_job(job):
    rel = job["path"]
    log(f"job: {rel}")
    ctx = "\n\n".join(f"=== CONTEXT {p} ===\n{read(p)}\n=== END {p} ===" for p in job.get("context", []) if read(p) is not None)
    current = read(rel)
    errors = tsc_errors_for(rel) if rel.endswith(".ts") else ""
    prompt = f"""{HOUSE_RULES}

=== API SUMMARY (exported symbols of each module) ===
{api_summary()}
=== END API SUMMARY ===

{ctx}

=== CURRENT {rel} ===
{current if current is not None else '(file does not exist yet)'}
=== END {rel} ===

=== TYPESCRIPT ERRORS IN {rel} ===
{errors or '(none reported)'}
=== END ERRORS ===

Task for {rel}:
{job['instructions']}

Change only what the task asks, plus the comments required by the house rules. Return the complete file(s).
"""
    label = re.sub(r"[^A-Za-z0-9.]+", "_", rel)
    files = parse(generate(prompt, job.get("max_tokens", 6000), label), rel)
    # Guard: a full-file rewrite must not silently drop exported symbols.
    if rel in files and current is not None and not job.get("allow_removals"):
        missing = exported_names(current) - exported_names(files[rel])
        if missing:
            log(f"  rewrite dropped exports {sorted(missing)}; asking again")
            retry = prompt + f"\nYour previous answer dropped these exported symbols: {', '.join(sorted(missing))}. " \
                             "They must stay, unchanged. Return the complete file again, including them.\n"
            files = parse(generate(retry, job.get("max_tokens", 6000), label + "-retry"), rel)
            still = exported_names(current) - exported_names(files.get(rel, ""))
            if still:
                log(f"  still missing {sorted(still)}; file NOT written")
                files.pop(rel, None)
    if not files:
        log("  no parseable output")
    for path, text in files.items():
        write(path, text)
        log(f"  wrote {path}")


def main():
    global ROUND_DIR
    with open(sys.argv[1], encoding="utf-8") as f:
        jobs = json.load(f)
    # One folder per round, named after the jobs file (round20.json -> rounds/round20/).
    # History is kept in the repository: qwen-history/<round>/ holds the job list, every prompt and every reply.
    # The round is named after the jobs file (round21.json), or after its folder when the file is roundNN/jobs.json.
    jobs_path = os.path.abspath(sys.argv[1])
    stem = os.path.splitext(os.path.basename(jobs_path))[0]
    round_name = os.path.basename(os.path.dirname(jobs_path)) if stem == "jobs" else stem
    ROUND_DIR = os.path.join(REPO, "qwen-history", round_name)
    os.makedirs(ROUND_DIR, exist_ok=True)
    target = os.path.join(ROUND_DIR, "jobs.json")
    if os.path.abspath(target) != jobs_path:
        shutil.copyfile(jobs_path, target)
    log(f"round folder: {ROUND_DIR}")
    for job in jobs:
        run_job(job)
    log("all jobs done")


if __name__ == "__main__":
    main()
