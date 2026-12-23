---
name: review-pr
description: Use when the user asks you to review a PR, a branch or a commit.
---

# Review a PR

Review the complete change independently before you read earlier review rounds. Give the report in the conversation. Do not edit code.

## Exclusions for all reviews

- Do not repeat the CI jobs in [CI in docs/development.md](../../../docs/development.md#ci). If a CI job failed or has not finished, report it. Do not do its work.
- Do not search for problems that are older than the change. If you find one by chance, tell the user in the conversation, apart from the report. The user decides what to do. If the change makes the problem worse, report that effect as a finding.
- Do not report style preferences. "I would write it differently" is not a finding.

## Get the change

- Branch: `git log main..HEAD` and `git diff main...HEAD`.
- Commit: `git show <sha>`.
- PR: `node "<script>" --before-review <N>`, `gh pr diff <N>` and `gh pr checks <N>`. Record the head commit.

For a PR, use the absolute path of [pr-history.mjs](scripts/pr-history.mjs) for `<script>`. Read `node "<script>" --help` for the inputs, output and exit codes. Run the script in the target repo.

## Review the change

State the intent in one paragraph: what the change must do. Use the PR body, the reasons in the commit messages, and the linked issue or design section. If the intent of the whole change is not clear, ask the user before you continue. Judge how well the change does the intent. Do not judge the intent.

For a PR, check its scope first (see [Pull requests](../../../CONTRIBUTING.md#pull-requests)). If you can judge two groups of decisions independently, record a candidate finding that names the groups and proposes a split.

Read each changed file around the change. Read the design docs for the area. The table "What to read first" in `AGENTS.md` names them.

Use the absolute path of [rule-docs.mjs](scripts/rule-docs.mjs) for `<rule-docs>`. Run `node "<rule-docs>"` in the root folder of the target repo to read the rule docs that this skill links. Do not read the other parts of these docs as background. Read a changed part of these docs like any changed file.

Use only these checks to find problems:

- **Goals:** Quote any goal in [docs/design/goals.md](../../../docs/design/goals.md) that the change breaks.
- **Docs:** Changes to behavior, parameters, settings or commands must update affected docs and `--help` in the same commit. Report disagreements with code. Do not choose a side ([Precedence](../../../docs/doc-rules.md#precedence)).
- **Writing:** Apply [Writing style](../../../docs/doc-rules.md#writing-style). In `CONTRIBUTING.md`, apply [Text for outside readers](../../../CONTRIBUTING.md#text-for-outside-readers), [Pull requests](../../../CONTRIBUTING.md#pull-requests), [Landing commit message](../../../CONTRIBUTING.md#landing-commit-message) and [Before you commit](../../../CONTRIBUTING.md#before-you-commit). Check that each statement of the reason in the PR body ends with a source mark that [Sources of the reason](../../../CONTRIBUTING.md#sources-of-the-reason) allows. Open the source of each linked statement. Check that the source supports each sentence of the statement. Then check the source against the other rules of Sources of the reason.
- **Correctness:** Show the failing execution path.
- **Root cause:** Does the change fix the cause, or does it only hide the symptom?
- **Tests:** Would a test fail if the behavior broke?
- **Simplicity:** Would a smaller change meet the intent? Look for dead code, an abstraction with one user and a new path beside an existing one.
- **Maintainability:** Does the next change in this area touch one place only? Look for a fact in two places, code in the wrong module, and a value in code that belongs in a data or config file.
- **Readability:** Can a reader understand the code with only the repo? Look for names that do not use the terms in [docs/design/GLOSSARY.md](../../../docs/design/GLOSSARY.md), and for comments that only repeat the code. Name the part that a reader can misread.

Search the complete change for all instances of each problem. Group them in one finding. Confirm each instance only if it meets all applicable evidence requirements:

- The change or PR body shows the problem on a second reading.
- For a claim about the whole repo, a search supports the claim. Show the matching locations.
- If the failure needs a special input, a real caller supplies it.

Exclude all other instances.

Dismiss a finding if one of these is true. Give the reason. The user can overturn it.

- The finding is wrong.
- No instance meets the evidence requirements.
- The problem is not worth a change.

Classify each other finding before you read earlier review rounds:

- **Act on:** The author must fix it before the merge, for example a bug, a broken rule or docs that do not agree with code. Only the maintainer can decline it.
- **Consider:** The fix is optional. Give the trade-off. The author can decline it, but only the maintainer can if the fix affects a design decision.

If you cannot tell whether a behavior is a problem, search the repo for the missing information. If the repo does not give it, write a question in place of a finding:

- State what you saw.
- State what information is missing.
- Name who can answer.
- State whether the merge must wait for the answer.

If all findings are small, leave Act on empty. Do not add findings to fill the report. If Act on has more than five findings, sort them again. Some are probably Consider.

## Check earlier review rounds

Skip this step for a branch or a commit.

An earlier review round is a review on GitHub or a report that the user gives you. The last round is the newest of them.

Run `node "<script>" <N>`. For a report from the user that is newer than the rounds on GitHub, add `--reviewed <commit>`. Use the commit that the report covers. If you do not know it, ask the user.

Check the findings and questions that are still open against the current change. A finding or a question is open until a later round gives it `Outcome: fixed` or `Outcome: no fix needed`. In a thread, a reply after that outcome keeps it open. The script prints a closed thread in short form.

Give each of them one outcome:

- `Outcome: fixed`: You verified the fix.
- `Outcome: no fix needed`: This PR needs no change for it. Give the reason.
- `Outcome: open`: It still needs a change, a decision or an answer. State what is missing.

Use `no fix needed` only in these cases:

- A person who can decline the finding declined it, and the reason applies. If the work moved to an issue, link the issue.
- The finding was wrong.
- The person who can answer the question answered it, and the answer shows that there is no problem.

For each finding, check all its locations and the problems that its fix added. A reply or a resolved thread does not prove a fix. If the finding is still open, add it to the current findings.

If the answer to a question shows a problem, classify the problem as a finding. If the change already fixes it, use `fixed`. Otherwise, use `open` and name the group.

A new finding is a current finding that no earlier round gave or asked about. For each new finding, check whether its problem was in the commit of the last round. Check behavior, not only the changed lines. A changed function can break an unchanged caller.

- The problem was there: state that the last round missed it.
- You cannot tell: state what you could not verify.

## Report

If a current finding is in a section or function where an earlier review round had one, run `review-design` on these findings. Put its cause and verdict in place of the findings that it explains.

Give the reviewed commit and the intent. If you could not verify something, state what and why. Then give the Act on findings, the Consider findings, the questions and the dismissed findings, in this order.

For each finding:

- Give the reason.
- Cite the doc and section of each rule that applies.
- List each instance under the finding. Give the evidence for each confirmed instance. For each excluded instance, state which evidence requirement it does not meet and why.

Start each finding with one line that gives its group and the problem. Start each question with one line that asks it. Give the location of each question and of each instance. Use `file:line` for a file. For the PR body, name the section or quote the relevant text. For PR scope, name the groups of decisions.

Give the outcome line and evidence for each earlier finding or question that you checked. Link its thread if it has one.

Do not report a check that found no problem.

## Publish only with permission

Publish the report as one GitHub review on the reviewed commit, not as a conversation comment. Do not publish the dismissed findings. Put each other part of the report only in the first place that applies:

1. If the finding or question already has a thread: a reply in that thread.
2. If the finding or question is new and has a diff location: a new thread at that location.
3. The review body.

Put the new threads and the replies in one review. Use the GraphQL API:

1. Create a pending review with `addPullRequestReview`.
2. Add each reply with `addPullRequestReviewThreadReply` and the ID of that review.
3. Submit the review with `submitPullRequestReview`.

A reply outside the review does not count as the outcome of a round.

Start each reply with its outcome line. Put the reason or the evidence on the lines after it.

Before you act on GitHub, show the user the plan (see `AGENTS.md`):

- The review, with its event.
- The new threads and the replies.
- The threads to resolve.

Do only the parts of the plan that the user authorizes. Resolve a thread only after you post its reply. Do not resolve a thread with `Outcome: open`.
