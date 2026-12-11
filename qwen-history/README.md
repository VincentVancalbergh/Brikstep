# Qwen build history

Brikstep's code is written by a local model, Qwen2.5-Coder 14B Instruct running in Ollama. Claude acts as the orchestrator: it writes the instructions, runs the build and tests, reviews the result, and decides what the next round asks for. Claude does not edit the extension's code directly.

This folder records that process so it can be reviewed later.

## Layout

- `qwen_jobs.py`: the runner. It takes a list of jobs, sends one prompt per file to Qwen, and writes back the files Qwen returns. It refuses a rewrite that drops an exported function, and asks Qwen again instead.
- `qwen_jobs.log`: one line per job with timings, for every round run from this folder.
- `roundNN/`: one folder per round.
  - `jobs.json`: Claude's instructions for that round, one entry per file.
  - `NN-<file>.prompt.md`: the exact prompt sent to Qwen. Claude's instructions are at the end, under "Task for".
  - `NN-<file>.response.md`: Qwen's reply, written as it is generated. A `-retry` suffix marks a second attempt.
- `early-rounds/`: rounds 1 to 4, before the runner existed. These were run by the `drive_qwen*.py` scripts, and their logs record the test output of each attempt.

## Gaps

- Rounds 5 to 19 only have `jobs.json`. Prompts and replies were not saved before round 20.
- Round 20's prompt and reply were first written to a temporary folder and copied here when the round finished.

## Running a round

From the repository root, with Ollama running and `qwen2.5-coder:14b` pulled:

```powershell
python qwen-history/qwen_jobs.py qwen-history/round21/jobs.json
```

The round folder is named after the jobs file, so keep job files named `roundNN.json` or place them as `roundNN/jobs.json`.
