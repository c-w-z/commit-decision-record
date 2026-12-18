# Contributing

This file gives the rules for commits, pull requests (PRs) and issues. People and AI assistants follow the same rules.

- Setup, build, test and CI: [docs/development.md](docs/development.md).
- How to write docs and comments: [docs/doc-rules.md](docs/doc-rules.md).
- The design goals that no change can break: [docs/design/goals.md](docs/design/goals.md). Only the maintainer can change a design goal.
- AI assistants also read [AGENTS.md](AGENTS.md).

## Text for outside readers

The reader of a PR, an issue, a commit body, a comment or a design doc has only the repo and the text. The reader did not see the conversation that made the text. AI assistants often copy words from the conversation into the text. Obey these rules:

- **Do not point to the conversation.** Do not write "as you said", "earlier", "the one above", "option B" or "this time". To point to earlier work, link an issue, a commit or a doc section.
- **Do not use temporary names.** Names and abbreviations that the conversation made up do not go into the text. Write terms as [docs/design/GLOSSARY.md](docs/design/GLOSSARY.md) gives them. Write other words in full the first time.
- **Make the text complete.** With only the text, the diff and the repo, the reader knows what changed and why.

### Cold-read check

Run this check on the text before you submit it.

1. Read the text again. Use only the diff and the repo. Do not use the conversation.
2. Find each phrase that breaks a rule above, for example "as discussed" or a name that the conversation made up. Rewrite it with the fact or the term that the rule gives.
3. Check each claim. The diff, the repo or a linked source must support it. For a statement of the reason, also follow [Sources of the reason](#sources-of-the-reason).

## Issues

Use a template in `.github/ISSUE_TEMPLATE/`. Complete all required fields. Complete optional fields only when they apply. Give the facts that a stranger needs to reproduce the problem or to judge the request.

## Pull requests

- Work on a feature branch. `main` accepts changes only through a PR (see [Branch protection](docs/development.md#branch-protection)).
- One PR holds one group of decisions that a reviewer can judge alone. If a PR holds two groups, split it into two PRs.
- Use a stack of PRs when a PR builds on another PR that is not merged, or when several PRs must land together. For the steps to create, update and merge a stack, see [Stacked pull requests](https://docs.github.com/en/pull-requests/reference/stacked-pull-requests) in the GitHub docs.
- One decision per commit, and moves in other commits than rewrites, make a PR easier to review. They are not required.
- Write the PR title and the PR body as [Message format](#message-format) says.
- Do not force-push `main`, and do not rewrite the commits that are in `main`.
- **Comment for the reviewer:** After you open the PR, add a comment. Name the main files and the files that only follow the change. Give the checks that CI does not do, with the results that you saw, for example a manual test or a measurement. Do not write a result that you did not see.
  - Do not write the result of a check that a CI job runs. CI shows it.
  - If you did no check beyond CI, write "None beyond CI".
  - For a visual change, attach a screenshot.

## Landing commit message

The maintainer merges a PR with a squash merge or a merge commit. With both, the merge makes the landing commit of the PR (see [docs/design/GLOSSARY.md](docs/design/GLOSSARY.md)). The PR title becomes its subject, and the PR body becomes its message.

- **A reason for the PR goes in its body.** A reason for a smaller choice can also be in a review thread.
- **Write the reason when you make the decision.** After the conversation ends, nobody can find the reason again.
- **Name the old place of moved text.** If a PR renames a file, splits a file or moves a section, its body names the old and the new place. `git log --follow` follows a renamed file, but `git log -L` does not follow a section to a different file.

### Message format

The message of a landing commit has this format:

```text
<type>[!]: <imperative summary>

## Why                 (only when the diff does not show the reason)

<why the change is needed or why you chose this solution, or both>

## Rejected            (only for the main decision)

- <option> — <why not>

## Cost                (only for the main decision)

- <a cost of the chosen option>

## Evidence            (only for the main decision, when a fact outside the diff and CI supports Why)

- <a fact that supports Why>

## Summary             (required)

- <a change at the level of behavior>

## Breaking change     (only with `!` after the type)

<what breaks and how to migrate>
```

Each item is a `##` section. Leave out a section that does not apply.

- Types: `feat`, `fix`, `docs`, `refactor`, `test`, `ci`, `chore`.
- Choose the type by the main effect of the change, not by the files it touches. For a PR, do not choose it by the types of its commits.
- Use `fix` when the main effect is to correct behavior that does not meet an existing goal.
  This includes incorrect instructions in docs and skills. Use `fix` even if another type also applies.
- Use `feat` to add a capability or intentionally change expected behavior.
  This includes changes to what docs and skills require or recommend.
- Use `docs` to improve wording, examples, or formatting without changing expected behavior.
- Write the message in the language that Languages in [docs/doc-rules.md](docs/doc-rules.md#writing-style) gives. Keep the type and the `##` headings of the format in English. Keep doc and section names as they are (`doc-rules#precedence`).
- **Why:** Say why the change is needed before you say why you chose this solution. Give a source for each statement (see [Sources of the reason](#sources-of-the-reason)).
- **Rejected, Cost and Evidence:** Each one holds a list with one item for each rejected option, accepted cost or fact.
  - `## Cost` gives a cost of the chosen option. A later reader then knows that the cost was accepted and not missed. To remove an accepted cost, first overturn the decision.
  - `## Evidence` gives facts that the diff and CI do not show. Examples are a measurement, an experiment or the behavior of an external program. Do not write the result of a check that a CI job runs, or the result of a grep.
  - For an overturned decision, give an item in `## Rejected` that says why the change does not keep it.
- Write each fact in one section only. A common mistake is to give the reason against a rejected option in `## Why` and again in `## Rejected`. Another is to give a cost of the chosen option in `## Why` and not in `## Cost`.
- **Summary:** Name each change at the level of behavior: which rule, step, command or output changes. Do not repeat what the diff shows, for example the text of a rule, in your own words or not. Do not give the reason for a detail. Do not list every commit.
- **Breaking change:** A change is breaking when the users of the project must change their files, settings or code to take it. Then add `!` after the type in the title, and add this section. In it, state what breaks and how to migrate.

Write the PR body with [.github/pull_request_template.md](.github/pull_request_template.md). The body holds only the record of the PR. Delete the comments of the template.

**Before the merge:** Make the body agree with the final diff. A review can change the PR after you write the body. The maintainer checks it again (see [Merging](#merging)).

### Sources of the reason

The reason follows these rules:

- Each statement needs a source that supports all of it, and ends with one source mark:
  - A link, when a public source supports the statement. For an issue or a PR of this repo, write `#<number>`. For a comment, write its URL with no link text. GitHub shows it as `#<number> (comment)`.
  - The GitHub account of the decision maker, for example `(@octocat)`, only when the words of that person in the conversation are the only source.
  - `(agent)`, only for the reason that an agent wrote when it made the choice with no person in the session.
- A source mark covers all consecutive sentences before it in the same paragraph or list item, with no other source mark in between.
- An item of `## Rejected` needs a source that shows that the decision maker did not take the option, and the reason. An item of `## Cost` needs a source that shows that the decision maker accepted the cost. A condition (`— holds while <condition>`) needs a source that says that the reason holds only under it.
- A statement that only the conversation supports uses the words of the decision maker. This also applies to the Rejected and Costs of an issue that an agent drafted. The `pull-request` skill gives the steps.
- Leave out a statement or an item that has no source. Do not write a note in its place.
- No statement repeats what the diff shows. The Summary of the PR gives what the PR changes.

## Merging

The maintainer merges. The merge copies the PR body into the landing commit (see [Landing commit message](#landing-commit-message)), and nobody can change that commit later.

1. For each PR that the merge includes, read the PR body and the final diff. The body must agree with the diff. If the body is wrong, edit the body before the merge.
   - Make sure that a review checked the sources of the reason in the final body. If a statement or its source changed after the review, check that statement again.
   - A statement with a GitHub account or `(agent)` has no source that you can see. Accept it, or ask for a change.
2. Do not change the commit subject or message at the merge: not in the merge dialog, and not with `--subject`, `--body`, `--body-file` or **Edit commit message** of `gh pr merge`. The subject ends with the PR number, which `trace-decision` uses to find the PR. If the message needs a change, edit the PR title or body instead, so that the change stays visible on the PR.
3. Before you confirm the merge, make sure that the subject will be the PR title with the PR number, and the message will hold the PR body. GitHub wraps the lines of the PR body at 72 characters. This is not a change of the message.
   - If the merge dialog on GitHub shows the subject and the message, read them, and do not edit them.
   - If they do not show, for example in a merge from the command line, check the merge settings instead (see [Merge settings in docs/development.md](docs/development.md#merge-settings)).
   - If the subject, the message or the setting is wrong, or you cannot check it, stop and fix the merge settings.
4. If the PRs of a stack must land together, merge them in one operation, from the top PR. Separate merges expose a state on `main` between the PRs. Otherwise, you can merge them one at a time, from the bottom.
   - A merge commit of two or more PRs of a stack in one operation gives one landing commit for all of them, and its message holds only the body of the top PR. The bodies of the lower PRs then stay only on GitHub.
   - A squash merge gives each PR of the stack its own landing commit with its own PR body.

## Before you commit

1. If you changed code, run the commands in [Build and test](docs/development.md#build-and-test).
2. Check these items:
   - Did you run the [Cold-read check](#cold-read-check) on the outside text (PR, issue, commit body, comment)?
   - Does the change affect a behavior, parameter, setting or command that a doc describes? If yes, change the doc and the `--help` text in the same commit.
   - Does the change add or change a decision? If yes, does the draft of the landing commit message follow [Message format](#message-format)? For a PR, the draft is its PR body.
   - Does a doc tell how something changed? Docs give only the current state (see [Writing style](docs/doc-rules.md#writing-style)).

<!-- TEMPLATE: Add the checks that CI cannot do, for example a manual check of visuals on a real device. -->

## Rejected approaches

| Approach | Why not |
|---|---|
| Each commit inside a PR as the unit of the decision record | It needs a rewrite of PR branches, a check of the commit structure and one merge method |
| Rebase merge | It puts each commit of a PR on the first-parent line of `main` without the PR body. Then the landing commits do not hold the reason of the PR |
| One default merge method | With the PR body as the commit message, a squash merge and a merge commit both put the PR body on the landing commit. A project that wants one method turns the other off |
| Require a squash merge for a stack of PRs | If both merge methods are enabled, pre-merge CI cannot see which method the maintainer selects. CI cannot enforce squash merges for stacks only. A merge commit of a stack loses only the bodies of the lower PRs from Git |
| An empty merge commit message | The reason of the PR then stays only on GitHub. The landing commit in `main` is the record that a review saw, the cheapest entry, and the one that an agent with no network can read |
| `Design: <doc>#<section>` line in the landing commit message | Nobody can change the line after the commit, but a heading can change, so the link breaks. A comment next to the code links the design section, and anybody can fix the comment when the heading changes. Without a comment link, the [`trace-decision`](.agents/skills/trace-decision/SKILL.md) skill goes from the lines to their commits |
| Do not repeat in the landing commit message a reason that a doc gives | A commit message is dated history and does not change. The doc gives the current reason, so the two do not compete. [Message format](#message-format) gives the landing commit message the `## Rejected` and `## Cost` sections, and the [`trace-decision`](.agents/skills/trace-decision/SKILL.md) skill reads them there |
| A `Supersedes` field or section that names the overturned decision | The author must know that the change overturns a decision, so a missing field can also mean that the author did not notice. The docs give only the current decision, so a reader does not need a marker to avoid an old decision. An item of `## Rejected` says why the change does not keep the earlier approach |
| An item of `## Rejected` with no reason, for an option that the decision maker rejected without a reason | A later reader cannot judge if the rejection still holds. The item does not stop a later proposal of the option. An agent can also read it as a ban, and then not take the option when nothing stands against it any more |
| A field line for an item of the landing commit message, for example `Rejected: <option>` | A field line does not show where an item with paragraphs or a list ends, and the PR page shows it as a paragraph. Each item has one form |
| The decision maker approves each reason that an agent drafted | A person often accepts a wrong reason that an AI proposes. The reason then looks like a reason of the person |
| Only statements with a public link | The reasons that the decision maker gives in the conversation get lost |
