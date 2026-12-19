---
name: update-template
description: Use when the user asks to update the repository from the template, to take the template changes, or to apply a template update.
---

# Update from the template

The command and the requirements are in Update from the template in `docs/template.md`. The settings, the exit codes and the output of the script are in the `--help` text of `tools/update-template/update.mjs`. This skill gives the steps that need a decision.

## Run the script

1. Run `git status -sb`. Make sure that the branch is the branch of the task. If tracked files have changes that you did not make, stop and ask the user.
2. Read the `--help` text before you read the report. Update from the template says how to print it.
3. Run the command of Update from the template. Read the whole report.
4. Act on the exit code (see Exit codes in the `--help` text):
   - `0`: go to Check the result.
   - `2`: go to Resolve the conflicts.
   - `1`: give the error to the user. Run `git status -sb`, and do not assume that the working tree is as it was. If the error asks for a base, ask the user for the template commit that the repository is based on, and give it to the script with `--base <commit>`. Do not guess the commit.

## Resolve the conflicts

For each conflict in the report:

1. Read both sides of the conflict. For a file/folder conflict, include the file that Git moved and all staged paths under the folder.
2. Keep the placeholder values, the sections that the project filled and the rules that the project added. Take the change of the template.
3. If you cannot keep both, stop. Ask the user which side to keep. Do not reword the text of the template to make both fit.
4. Resolve all paths of the conflict together. For a file/folder conflict, put the chosen file or folder at the original path. Do not leave a temporary path that Git created.
5. Stage the result for all affected paths, including deletions.

## Check the result

1. Run the placeholder check of Quick start in `docs/template.md`, and fill what its matches need from the project. If you do not know a value, ask the user.
2. Tell the user which template changes the script did not apply. Ask before you replace any content of the repository by hand.
3. Tell the user which `[path]` sections of `.template-source` the script changed. If the user rejects a section change, stop. Ask whether to discard the update.
4. Do the step for breaking changes in Update from the template. Ask the user before you do a step that changes a GitHub setting. Give the user the steps that you did not do.
5. Run the checks in Before you commit in `CONTRIBUTING.md`.

## Commit

- Do the step for the commit in Update from the template, with the `commit` skill.
- For template changes that the user rejects, follow the `pull-request` skill and Sources of the reason in `CONTRIBUTING.md`.
