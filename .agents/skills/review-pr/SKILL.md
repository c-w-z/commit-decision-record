---
name: review-pr
description: Use when the user asks you to review a PR, a branch or a commit.
---

# Review a PR

Give the report in the conversation. Do not edit code. Ask before you post a GitHub comment.

## Get the change

- Branch: `git log main..HEAD` and `git diff main...HEAD`.
- Commit: `git show <sha>`.
- PR: `gh pr view <N>`, `gh pr diff <N>` and `gh pr checks <N>`. Report failed CI jobs. Do not repeat CI checks (see `docs/development.md`).

## Review the change

State the intent in one paragraph from the PR body, commit messages and linked issues or design docs. If the intent is unclear, ask the user before you continue. Judge the change against the intent, not the intent itself.

Check PR scope first. If you can judge two groups of decisions independently, name the groups and propose a split.

Exclude problems that predate the change and matters of personal style from all checks. Read each change in context and the design docs that `AGENTS.md` lists. Use only these checks:

- **Goals:** Quote any goal in `docs/design/goals.md` that the change breaks.
- **Docs:** Changes to behavior, parameters, settings or commands must update affected docs and `--help` in the same commit. Report disagreements with code. Do not choose a side.
- **Writing:** Apply `docs/doc-rules.md`. In `CONTRIBUTING.md`, check Text for outside readers, Pull requests, Landing commit message and Before you commit. Check each reason in the PR body against Sources of the reason, including its source mark. Open each linked source, even a review comment. Check that it supports each sentence.
- **Correctness:** Show the failing execution path.
- **Root cause:** Does the fix remove the cause or hide the symptom?
- **Tests:** Would a test fail if the behavior broke?
- **Simplicity:** Can you remove dead code, an abstraction or a parallel path and still meet the intent?
- **Maintainability:** Would one change require edits in multiple places? Check for repeated facts, misplaced code and hardcoded settings.
- **Readability:** Identify what a reader could misread. Check terms against `docs/design/GLOSSARY.md` and flag comments that repeat code.

Search the complete change for every instance of each problem. Recheck each instance against the change or PR body. For claims about the whole repo, show the matching locations. If a failure needs a special input, find a real caller that supplies it. Exclude instances that fail any applicable check. Group instances of one problem in one finding.

Classify each finding:

- **Act on** and **Consider:** Use `docs/design/GLOSSARY.md`. Give the trade-off for Consider. Leave Act on empty for minor findings. Recheck the classification if Act on has more than five findings.
- **Noted:** True, but not worth work now.
- **Dismissed:** No instance passed verification. Say why.

## Report

If three or more distinct Act on or Consider findings share a cause, run `review-design`. Replace those findings with its cause and verdict. Count findings, not locations.

Give the intent and CI status. Report findings by group in the order above. For each finding, give the reason and cite applicable rules by document and section.

Locate each instance by `file:line`, PR section or decision group. Give evidence for each confirmed instance. Explain which check failed for each excluded instance and why.
