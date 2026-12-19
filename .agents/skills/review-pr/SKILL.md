---
name: review-pr
description: Use when the user asks you to review a PR, a branch or a commit.
---

# Review a PR

The deliverable is a report in the conversation. Do not edit code. Ask the user before you post a GitHub comment (see `AGENTS.md`).

## What you do not check

Do not report these. Do not run the checks of CI again.

- The jobs in CI in `docs/development.md`.
- Problems that were in the code before the change.
- Style preferences. "I would write it differently" is not a finding. A readability finding must name the part that a reader can misread.
- A failure that needs a case with no real caller. Find the call site, or drop the finding.

## 1. Get the change

- PR: run `gh pr view <N>`, `gh pr diff <N>` and `gh pr checks <N>`.
- Branch: run `git log main..HEAD` and `git diff main...HEAD`.
- Commit: run `git show <sha>`.

If CI failed, report the failed job. Do not do the work of that job.

## 2. State the intent

Write one paragraph: what the change must do. Use the PR body, the reasons in the commit messages, and the linked issue or design section. If the intent is not clear, ask the user before you continue.

You judge how well the change does the intent. You do not judge the intent.

For a PR, check its scope first (see Pull requests in `CONTRIBUTING.md`). Can you judge two groups of decisions independently? If so, record a candidate finding that names the groups and proposes a split.

## 3. Read the context

Read each changed file around the change. Read the design docs for the area. The table "What to read first" in `AGENTS.md` names them.

## 4. Find candidate findings

In this step, use only these checks to find candidate findings.

1. Design goals in `docs/design/goals.md`. Does the change break a goal? Quote the goal.
2. Docs and code. A change to behavior, a parameter, a setting or a command must change the affected docs and `--help` in the same commit. If a doc and the code do not agree, report it. Do not choose a side (see Precedence in `docs/doc-rules.md`).
3. Writing style in `docs/doc-rules.md`. These sections of `CONTRIBUTING.md`: Text for outside readers, Pull requests, Landing commit message, Before you commit. Check that each statement of the reason in the PR body ends with a source mark that Sources of the reason in `CONTRIBUTING.md` allows. Open the source of each linked statement. Check that the source supports each sentence of the statement. Then check the source against the other rules of Sources of the reason.
4. Correctness. Write the execution path that fails.
5. Root cause. Does the change fix the cause, or does it only hide the symptom?
6. Tests. Does a test fail when the behavior breaks?
7. Simplicity. Is there a smaller change that does the same intent? Look for dead code, an abstraction with one user, and a new path next to an existing path.
8. Maintainability. Does the next change in this area touch one place only? Look for a fact in two places, code in the wrong module, and a value in code that belongs in a data or config file.
9. Readability. Can a reader understand the code with only the repo? Look for names that do not use the terms in `docs/design/GLOSSARY.md`, and for comments that only repeat the code.

For each finding, cite the doc and section of any rule that applies.

## 5. Check each finding again

For each candidate finding, search the complete change for all instances of the same problem. Check each instance separately:

1. Read the relevant part of the change or PR body again. Check that the evidence shows the problem.
2. If the finding says "the project always does X", search the repo. Show the places that do X.
3. If the finding needs a special input, find the real caller that gives that input.

Confirm each instance that passes all applicable checks. Exclude the others. Keep all instances of the same problem in one finding. Move the finding to Dismissed only if no instance passes.

## 6. Sort the findings

Put each finding in Act on or Consider (see `docs/design/GLOSSARY.md`), or in one of these groups. Act on holds, for example, a bug, a broken rule and docs that do not agree with code. For a Consider finding, give the trade-off.

|Group|Meaning|
|---|---|
|Noted|True, but not worth work now.|
|Dismissed|Wrong, or the check in step 5 failed. Give the reason. The user can overturn it.|

- If all findings are small, leave Act on empty. Do not add findings to fill the report.
- If Act on has more than 5 findings, sort them again. Some are probably Consider.
- If 3 or more distinct findings in Act on or Consider share one cause, run `review-design` on them. Count findings, not locations. Put its cause and verdict in the report in place of those findings.

## Report

Use these parts in this order:

1. Intent: the paragraph from step 2.
2. CI: the status from step 1.
3. Act on, Consider, Noted, Dismissed: give the reason for each finding. List each instance under its finding:
   - Give the evidence for each confirmed instance.
   - For each excluded instance, state which check failed and why.

Give the location of each instance. Use `file:line` for a file. For the PR body, name the section or quote the relevant text. For PR scope, name the groups of decisions.
