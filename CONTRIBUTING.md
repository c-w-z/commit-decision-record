# Contributing

This file gives the rules for commits, pull requests (PRs) and issues. People and AI assistants follow the same rules.

- Setup, build, test and CI: [docs/development.md](docs/development.md).
- How to write docs and comments: [docs/doc-rules.md](docs/doc-rules.md).
- The design rules that no change can break: Rules in [docs/design/overview.md](docs/design/overview.md#rules). Only the maintainer can change a rule.
- AI assistants also read [AGENTS.md](AGENTS.md).

## Branches and PRs

- Work on a feature branch. `main` accepts changes only through a PR (see [Branch protection](docs/development.md#branch-protection)).
- One PR holds one group of decisions that a reviewer can judge alone. If a PR holds two groups, split it into two PRs.
- The maintainer merges a PR with a squash merge or a merge commit. With both, the PR title becomes the subject and the PR body becomes the message of the commit that goes into `main`. This commit is the landing commit of the PR.
- Prefer a squash merge for a stack of PRs. Then each PR gets its own landing commit with its own PR body. A merge commit gives one landing commit for the whole stack, and its message holds only the body of the top PR. The bodies of the lower PRs then stay only on GitHub.
- To fix a conflict with `main`, merge `main` into the PR branch, or rebase the branch on `main`. After a rebase, update the PR with `git push --force-with-lease`. For a branch in a stack of PRs, use `gh stack rebase` and `gh stack push`: GitHub merges a stack only when its history is linear.
- Do not force-push `main`, and do not rewrite the commits that are in `main`.

## Commits

- **The PR body gives the reason of the PR.** It becomes the message of the landing commit (see [Branches and PRs](#branches-and-prs)). A reason for a smaller choice can also be in a commit of the PR or in a review thread.
- **Write the reason when you make the decision.** After the conversation ends, nobody can find the reason again.
- **Name the old place of moved text.** If a PR renames a file, splits a file or moves a section, its body names the old and the new place. `git log --follow` follows a renamed file, but `git log -L` does not follow a section to a different file.
- One decision per commit, and moves in other commits than rewrites, make a PR easier to review. They are not required.
- A decision to change nothing has no diff. Write it as a rejected option in the doc of the area (see Where to write in [docs/doc-rules.md](docs/doc-rules.md#where-to-write)).

### Message format

```text
<type>[!]: <imperative summary>

[- optional list of the changes, for large commits]

Why: <the reason>                           (only when the diff does not show the reason)
Rejected: <alternative> — <why not>         (one line for each alternative that you considered)
Cost: <a downside of the chosen option>     (one line for each known downside that you accept)
Evidence: <a fact that supports Why>        (only when a fact outside the diff and CI supports Why)
Supersedes: <the earlier decision>          (only when this commit overturns a decision)

BREAKING CHANGE: <what breaks and how to migrate>   (use with `!` after the type)
```

Choose the type by the main effect of the change, not by the files it touches.

| Type | Use |
|---|---|
| `feat` | Add a capability or intentionally change expected behavior. |
| `fix` | Correct behavior that does not meet an existing goal. This includes incorrect instructions in docs and skills. |
| `docs` | Improve wording, examples, or formatting without changing what readers should do. |
| `refactor` | Change internal structure without changing external behavior. |
| `test` | Add or change tests without changing the behavior under test. |
| `ci` | Change how CI runs. Use `fix` instead to correct a CI bug. |
| `chore` | Perform maintenance not covered by another type. |

- Write the message in English. Keep doc and section names as they are (`architecture#modules`).
- `Evidence` gives facts that the diff and CI do not show. Examples are a measurement, an experiment or the behavior of an external program. Do not write build or test results, or the results of a grep or a link check. CI checks them.
- `Cost` gives a downside that the chosen option keeps. A later reader then knows that the downside was accepted and not missed. To remove an accepted downside, first overturn the decision.
- Write each fact in one field only. A common mistake is to give the reason against an alternative in `Why` and again in `Rejected`. Another is to give a downside of the chosen option in `Why` and not in `Cost`.
- A PR body gives the `Rejected:`, `Cost:` and `Evidence:` lines in its Why section, and has its own Breaking change and Supersedes sections (see [Pull requests](#pull-requests)).

## Text for outside readers

The reader of a PR, an issue, a commit body, a comment or a design doc has only the repo and the text. The reader did not see the conversation that made the text. AI assistants often copy words from the conversation into the text. Obey these rules:

- **Do not point to the conversation.** Do not write "as you said", "earlier", "the one above", "option B" or "this time". To point to earlier work, link an issue, a commit or a doc section.
- **Do not use temporary names.** Names and abbreviations that the conversation made up do not go into the text. Write design terms as [docs/design/GLOSSARY.md](docs/design/GLOSSARY.md) gives them. Write other words in full the first time.
- **Make the text complete.** With only the text, the diff and the repo, the reader knows what changed and why.

## Pull requests

Use [.github/pull_request_template.md](.github/pull_request_template.md). The PR body becomes the message of the landing commit, so it holds only the record of the PR. Delete the comments of the template.

- **Title:** `<type>[!]: <imperative summary>`, with the types of [Message format](#message-format). The title becomes the subject of the landing commit. If the commits of the PR have different types, use the type of the main decision.
- **Body:** English. Keep doc and section names as they are.
- **Why:** State the problem and why it is a problem. Link the issue or the design section that holds the reason. If the main decision has rejected options, accepted downsides or evidence, add the `Rejected:`, `Cost:` and `Evidence:` lines of [Message format](#message-format) after the text. The PR body becomes the landing commit message, so these lines stay in Git also after a squash merge.
- **Summary:** State what the PR does. Do not list every commit.
- **Breaking change:** A change is breaking when the users of the project must change their files, settings or code to take it. Then add `!` after the type in the title. In this section, state what breaks and how to migrate. Otherwise delete the section.
- **Supersedes:** If the PR overturns an earlier decision, name it in this section, with the commit, PR or doc section that holds it. A `Supersedes:` line in a commit of the PR is not enough: after a squash merge, that commit is not in Git. If the PR overturns no decision, delete the section.
- **Before the merge:** Make the body agree with the final diff. A review can change the PR after you write the body. The maintainer checks it again (see [Merging](#merging)).
- **Comment for the reviewer:** After you open the PR, add a comment. Name the main files and the files that only follow the change. Give the checks that CI does not do, with the results that you saw, for example a manual test or a measurement. Do not write a result that you did not see.
  - Do not write build, test or link check results. CI shows them.
  - If you did no check beyond CI, write "None beyond CI".
  - For a visual change, attach a screenshot.

## Merging

The maintainer merges. The merge copies the PR body into the landing commit (see [Branches and PRs](#branches-and-prs)), and nobody can change that commit later.

1. For each PR that the merge includes, read the PR body and the final diff. The body must give the reason of the PR, and it must agree with the diff. If the body is wrong, edit the body before the merge.
2. Do not change the commit subject or message at the merge: not in the merge dialog, and not with `--subject`, `--body`, `--body-file` or **Edit commit message** of `gh pr merge`. The subject ends with the PR number, which `trace-decision` uses to find the PR. If the message needs a change, edit the PR title or body instead, so that the change stays visible on the PR.
3. Before you confirm the merge, make sure that the subject will be the PR title with the PR number, and the message will hold the PR body.
   - If the merge dialog on GitHub shows the subject and the message, read them, and do not edit them.
   - If they do not show, for example in a merge from the command line, check the merge settings instead (see [Merge settings in docs/development.md](docs/development.md#merge-settings)).
   - If the subject, the message or the setting is wrong, or you cannot check it, stop and fix the merge settings.
4. If several PRs must land together, use a stack of PRs. Merge the stack in one operation. Separate merges expose a state on `main` between the PRs.

## Issues

Use a template in `.github/ISSUE_TEMPLATE/`. Complete all required fields. Complete optional fields only when they apply. Give the facts that a stranger needs to reproduce the problem or to judge the request.

## Before you commit

1. If you changed code, run the commands in [Build and test](docs/development.md#build-and-test).
2. Check these items:
   - Can a reader understand the outside text (PR, issue, commit body, comment) with only the diff and the repo? Does it point to the conversation or use a temporary name?
   - Does the change affect a behavior, parameter, setting or command that a doc describes? If yes, change the doc and the `--help` text in the same commit.
   - Does the change add or change a decision? If yes, does the PR body or a commit body give the reason?
   - Does a doc tell how something changed? Docs give only the current state (see [Writing style](docs/doc-rules.md#writing-style)).

<!-- TEMPLATE: Add the checks that CI cannot do, for example a manual check of visuals on a real device. -->

## History

Docs give only the current state, so that old content does not go into the context of AI assistants. Git holds the history. Search it only when you need it.

AI assistants search history with the skill `trace-decision`. They use it only when somebody asks for the reason for a decision or for an earlier version, or before they overturn a decision.

## Rejected approaches

| Approach | Why not |
|---|---|
| Each commit inside a PR as the unit of the decision record | It needs a rewrite of PR branches, a check of the commit structure and one merge method. The problems that these rules prevent did not occur, and their costs did |
| Rebase merge | It puts each commit of a PR on the first-parent line of `main` without the PR body. Then the landing commits do not hold the reason of the PR |
| One default merge method | With the PR body as the commit message, a squash merge and a merge commit both put the PR body on the landing commit. A project that wants one method turns the other off |
| Require a squash merge for a stack of PRs | CI does not see the merge method that the person who merges selects, so the rule would have no check. A stack is rare, and a merge commit of a stack loses only the bodies of the lower PRs from Git |
| An empty merge commit message | The reason of the PR then stays only on GitHub. The landing commit in `main` is the record that a review saw, the cheapest entry, and the one that an agent with no network can read |
| `Design: <doc>#<section>` line in the commit body | Nobody can change the line after the commit, but a heading can change, so the link breaks. A comment next to the code links the design section, and anybody can fix the comment when the heading changes. Without a comment link, the [`trace-decision`](.agents/skills/trace-decision/SKILL.md) skill goes from the lines to their commits |
| Do not repeat in the commit body a reason that a doc gives | A commit body is dated history and does not change. The doc gives the current reason, so the two do not compete. [Message format](#message-format) gives the commit body the `Rejected` and `Cost` fields, and the [`trace-decision`](.agents/skills/trace-decision/SKILL.md) skill reads them there |
