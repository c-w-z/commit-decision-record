---
name: update-template
description: Use when the user asks to update the repository from the template, to take the template changes, or to apply a template update.
---

# Update from the template

The command and the requirements are in Update from the template in `docs/template.md`. The settings, the exit codes and the output of the script are in the `--help` text of `tools/update-template/update.mjs`. This skill gives the steps that need a decision.

## Run the script

1. Run `git status -sb`. Make sure that the branch is the branch of the task. If tracked files have changes that you did not make, stop and ask the user.
2. Run the command of Update from the template. Read the whole report.
3. Act on the exit code (see Exit codes in the `--help` text):
   - `0`: go to Check the result.
   - `2`: go to Resolve the conflicts.
   - `1`: give the error to the user. Run `git status -sb`, and do not assume that the working tree is as it was. If the error asks for a base, ask the user for the template commit that the repository is based on, and give it to the script with `--base <commit>`. Do not guess the commit.

## Resolve the conflicts

For each unmerged path:

1. Read both sides of the conflict.
2. Keep the setup choices of the project: the placeholder values, the sections that the project filled from the template comments, and the rules that the project added. Take the change of the template.
3. If you cannot keep both, stop. Ask the user which side to keep. Do not reword the text of the template to make both fit.
4. Resolve the conflict in the file, and finish it as the step for conflicts in Update from the template says.

## Check the result

1. Run the placeholder check of Quick start in `docs/template.md`, and fill what its matches need from the project. If you do not know a value, ask the user.
2. Go through the paths that the report lists as not merged or not added, and the `[path]` sections that it lists as changed. For each one, tell the user what the template changed or added, and ask whether to take the change by hand. Do not change the file without the answer.
3. Do the step for breaking changes in Update from the template. Ask the user before you do a step that changes a GitHub setting. Give the user the steps that you did not do.
4. Run the checks in Before you commit in `CONTRIBUTING.md`.

## Commit

- Do the step for the commit in Update from the template, with the `commit` skill.
- For each template change that the user does not take, ask for the reason. Write it as an item of `## Rejected`, with the source that Sources of the reason in `CONTRIBUTING.md` gives.
