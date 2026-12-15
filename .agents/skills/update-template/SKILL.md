---
name: update-template
description: Use when the user asks to update the repository from the template, to take the template changes, or to apply a template update.
---

# Update from the template

The command, the requirements and the report of the script are in Update from the template in `docs/template.md`. The `--help` text of `tools/update-template/update.mjs` gives its settings. This skill gives the steps that need a decision.

## Run the script

1. Run `git status -sb`. Make sure that the branch is the branch of the task. If tracked files have changes that you did not make, stop and ask the user.
2. Do steps 1 and 2 of Update from the template. Read the whole report.
3. Act on the exit code:
   - `0`: the merge has no conflicts. Go to Check the result.
   - `2`: the merge has conflicts. Go to Resolve the conflicts.
   - `1`: the script printed an error on stderr. An error before the script writes the merge result changes no file. A Git error after that point can leave the working tree changed. Run `git status -sb`, and do not assume that the working tree is as it was. Give the error to the user. If the error asks for a base, ask the user for the template commit that the repository is based on, and give it to the script with `--base <commit>`. Do not guess the commit.

## Resolve the conflicts

For each unmerged path:

1. Read both sides of the conflict.
2. Keep the setup choices of the project: the placeholder values, the filled `TEMPLATE:` sections and the rules that the project added. Take the change of the template.
3. If you cannot keep both, stop. Ask the user which side to keep. Do not reword the text of the template to make both fit.
4. Remove the conflict markers. Run `git add <path>`.

## Check the result

1. Run the placeholder check in step 2 of Quick start in `docs/template.md`. Act only on a match that is a placeholder or a template comment that the project must fill. A line that only names the text, for example a line of a skill or a doc that describes the check, is not one. Each placeholder and template comment that you act on needs a value or a section from the project. If you do not know it, ask the user.
2. Go through the paths in the groups of the report that start with `Not merged` or `Not added`. For each path, tell the user what the template changed or added, and ask whether to take the change by hand. Do not change the file without the answer. Do the same for the `[path]` sections of `.template-source` that the report lists as changed.
3. Read the breaking changes of the report. Each one can need a step outside the files, for example a label or a repository setting. Ask the user before you do a step that changes a GitHub setting. Give the steps that you did not do to the user.
4. Run the checks in Before you commit in `CONTRIBUTING.md`.

## Commit

- Make one commit with the `commit` skill. `.template-source` is in the commit, and it records the new template commit.
- For each template change that the user does not take, ask for the reason. Write it in `## Rejected` of the PR body, with the source of the reason that the `pull-request` skill gives. Do not write a reason that the user did not give.
