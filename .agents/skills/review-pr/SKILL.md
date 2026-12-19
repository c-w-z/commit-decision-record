---
name: review-pr
description: Use when the user asks you to review a PR, a branch or a commit.
---

# Review a PR

Review the complete change independently before you read earlier reviews. Give the report in the conversation. Do not edit code.

## Get the change

- Branch: `git log main..HEAD` and `git diff main...HEAD`.
- Commit: `git show <sha>`.
- PR: `gh pr view <N> --json title,body,commits,headRefOid`, `gh pr diff <N>` and `gh pr checks <N>`. Record the head commit. Report failed CI jobs. Do not repeat CI checks (see `docs/development.md`).

For a PR, use the absolute path of [previous-reviews.mjs](scripts/previous-reviews.mjs) for `<script>`. Read `node "<script>" --help` for the inputs, output and exit codes. Run `node "<script>" --before-review <N>` in the target repo for the author's context.

## Review the change

State the intent in one paragraph from the PR body, commit messages and linked issues or design docs. If the intent is unclear, ask the user before you continue. Judge the change against the intent, not the intent itself.

Check PR scope first (Pull requests in `CONTRIBUTING.md`). If you can judge two groups of decisions independently, record a candidate finding that names them and proposes a split.

Exclude problems that predate the change and matters of personal style from all checks. Read each change in context and the design docs that `AGENTS.md` lists. Use only these checks:

- **Goals:** Quote any goal in `docs/design/goals.md` that the change breaks.
- **Docs:** Changes to behavior, parameters, settings or commands must update affected docs and `--help` in the same commit. Report disagreements with code. Do not choose a side (Precedence in `docs/doc-rules.md`).
- **Writing:** Apply `docs/doc-rules.md`. In `CONTRIBUTING.md`, check Text for outside readers, Pull requests, Landing commit message and Before you commit. Check that each statement of the reason in the PR body ends with an allowed source mark. Open each linked source. Check that it supports every sentence of the statement and meets the other rules in Sources of the reason.
- **Correctness:** Show the failing execution path.
- **Root cause:** Does the fix remove the cause or hide the symptom?
- **Tests:** Would a test fail if the behavior broke?
- **Simplicity:** Would a smaller change meet the intent? Look for dead code, an abstraction with one user and a new path beside an existing one.
- **Maintainability:** Would one change require edits in multiple places? Check for repeated facts, misplaced code and hardcoded settings.
- **Readability:** Can a reader understand the code with only the repo? Identify what a reader could misread. Check terms against `docs/design/GLOSSARY.md` and flag comments that repeat code.

Search the complete change for all instances of each problem. Group them in one finding. Confirm each instance only if it meets all applicable evidence requirements:

- The change or PR body shows the problem on a second reading.
- For a claim about the whole repo, a search supports the claim. Show the matching locations.
- If the failure needs a special input, a real caller supplies it.

Exclude all other instances.

Classify each finding before you read earlier reviews:

- **Act on** and **Consider:** Use `docs/design/GLOSSARY.md`. Bugs, broken rules and disagreements between docs and code belong in Act on. Give the trade-off for Consider. Leave Act on empty for minor findings. Do not add findings to fill the report. Recheck the classification if Act on has more than five findings.
- **Noted:** True, but not worth work now.
- **Dismissed:** The finding is wrong or no instance meets the evidence requirements. Say why. The user can overturn the dismissal.

## Check earlier reviews (PR only)

Run `node "<script>" <N>`. Include reports from the user. For a report outside GitHub, add `--reviewed <commit>` if you know its commit. Otherwise ask which commit the report covers.

Check each earlier finding against the current change, including all locations and any problems the fix introduced. A reply or a resolved thread does not prove a fix. Do not repeat a suggestion if the author's reason for declining it still applies. Combine remaining problems with the current findings.

For each new finding, ask whether the problem occurred in the last reviewed version. Check behavior, not just changed lines. A changed function can break an unchanged caller.

- If the last review missed an Act on finding, flag the omission.
- Move a missed Consider finding to Noted.
- Otherwise keep the independent classification. If the evidence is incomplete, state what you could not verify.

## Report

If three or more distinct Act on or Consider findings share a cause, run `review-design`. Replace those findings with its cause and verdict. Count findings, not locations.

Give the reviewed commit, intent, CI status and limits of the evidence. Report findings by group in the order above. For each finding, give the reason and cite applicable rules by document and section.

Locate each instance by `file:line`, PR section or decision group. Give evidence for each confirmed instance. For each exclusion, name the unmet evidence requirement and explain why.

Link earlier threads for outstanding problems. For earlier findings without threads, give the outcome and evidence.

## Publish only with permission

Ask before you post the review or resolve threads. List the open threads you propose to resolve and why. Resolve only the authorized threads where you verified the fix or the reason to decline still applies.

Post one GitHub review on the reviewed commit, not a conversation comment. The body and inline comments form one report. Put evidence for each diff location in its thread. Use the body for shared reasoning and findings without a diff location. Do not repeat or list inline comments in the body.
