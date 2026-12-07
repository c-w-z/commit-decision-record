---
name: pull-request
description: Use before you write a PR or an issue, and before you merge a PR.
---

# Pull request and issue

The rules are in `CONTRIBUTING.md`: Branches and PRs, Text for outside readers, Pull requests and Issues. The reader has only the repo and your text. The reader did not see the conversation. This skill gives the procedure.

## Before you open

1. Make sure that the commits are done.
2. Check the scope. The PR must hold one group of decisions that a reviewer can judge alone. If it holds two groups, split it into two PRs.

## Write the text

- For a PR, follow Pull requests in `CONTRIBUTING.md`. Also write the comment for the reviewer now, and run the cold-read check on it. Ask the user for both actions in one request: to open the PR and to post the comment.
- For an issue, follow Issues in `CONTRIBUTING.md`.
- Write a commit hash as plain text. Do not put it in backticks. GitHub links a plain hash to its commit, but it does not link a hash in a code span.

## Sources of the reason

Do these steps for the reason in a PR body, and for the Rejected and Costs of an issue that you drafted. The rules are in Sources of the reason in `CONTRIBUTING.md`.

1. Find the source of each statement before you give it a source mark. Do this also for a statement that has no mark yet.
2. Find each statement that only the conversation supports. In a PR body, it ends with the GitHub account of the decision maker.
3. For each, quote the words of the decision maker that support it. Show the statements and the quotes in the request to open the PR or to post the issue.
4. If the conversation has no words of the decision maker for a statement, delete the statement. You can ask an open question, for example "Why this choice?". Do not name an option or a reason that the decision maker did not name. The answer, in the words of the decision maker, is the source.

## Cold-read check

Run this check on the title and the body before you submit.

1. Read the text again. Use only the diff and the repo. Do not use the conversation.
2. Find each phrase that points to the conversation. Examples: "as you said", "earlier", "the above", "option B", "this time", "as discussed". Rewrite it with the fact that it points to, or link a commit, an issue or a doc section.
3. Find each name or abbreviation that you or the user made up in the conversation. Replace it with the term in `docs/design/GLOSSARY.md`. If no term exists, write the full description.
4. Check each claim. The diff, the repo or a linked source must support it. Two kinds of statement have no such source:
   - A statement that ends with a GitHub account has its check in Sources of the reason.
   - A statement that ends with `(agent)` gives the reason that you wrote when you made the choice with no person in the session. Keep it only in that case.

## Labels

If you have triage access or more, add labels when you open the issue or the PR (`gh issue create --label`, `gh pr create --label`).

- Run `gh label list` and read the descriptions. The descriptions define the labels.
- Add one `type/` label. An issue template adds it to a new issue. Make sure that it is correct.

## After you open

1. For a PR, post the comment for the reviewer.
2. Report the PR or issue number and the branch.

## Before the merge

Follow Merging in `CONTRIBUTING.md`. Ask the user before you merge, and before you change a PR body.

- The final diff of a PR: `gh pr diff <number>`.
- To update a body, write it, run the cold-read check on it, then run `gh pr edit <number> --body-file <file>`.
- To merge a single PR without prompts, give a merge method that the merge settings allow: `gh pr merge <number> --squash` or `gh pr merge <number> --merge`. Without a merge method, `gh pr merge` fails in a session without prompts and does not merge.
