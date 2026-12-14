# commit-decision-record

A GitHub template repository for projects that people and AI coding agents build together. The docs show only the current decisions. The reason for each decision is in the commit that makes it.

> [!WARNING]
> This template is new and changes often. A change can remove or replace a rule, a check or a setup step. Record the commit that you copied in `.template-source` (see [Quick start](docs/template.md#quick-start)). To take later changes, see [Update from the template](docs/template.md#update-from-the-template).

If you like this template, please give it a ⭐. Stars show me that it is useful, and help others find it.

## The problem

Code shows what a project does. It does not show why. Without the reason, a person or an AI agent can change a decision and break what it protected. An agent can also propose an option that the team rejected before.

A decision record keeps the reason. Records in separate files have two common problems:

- Old records stay in the repository. An AI agent searches the repository and reads them too, so it can act on an overturned decision.
- A record is one more step after the change. People skip it, or the record gets out of step with the code.

This template keeps each reason in the commit that makes the change. The docs show only the current state.

## How it works

### A commit holds its reason

An excerpt of a real commit from this repo, [80dc651](https://github.com/c-w-z/commit-decision-record/commit/80dc651). It gives a rejected option and an accepted cost of the decision:

```text
docs: add a Cost field for the accepted downsides of a decision

Rejected: Name the field `Consequences` as in ADR templates — ADR consequences include the benefits too, and these overlap Why.
Cost: The writer of a commit message checks one more field.
```

The PR body becomes the message of the landing commit on `main`. A single merge commit for several PRs in a stack holds only the body of the top PR. See [Message format in CONTRIBUTING.md](CONTRIBUTING.md#message-format) for the PR body format.

### An agent finds the reason in Git history

Ask an agent: "Why do commit messages have no `Status` field, as ADRs do?" The rules in CONTRIBUTING.md and docs/ do not answer it. The [`trace-decision`](.agents/skills/trace-decision/SKILL.md) skill reads the current docs first, then searches the history and cites each source. [A real report](https://github.com/c-w-z/commit-decision-record/issues/37#issuecomment-7267583468) answers the question from commit [80dc651](https://github.com/c-w-z/commit-decision-record/commit/80dc651) and gives its date. It also marks one point as an inference, and says that the commit behind that point is later than 80dc651.

### The docs show only the current state

When a commit changes a decision, it also changes the affected docs. The docs give the current decision. Git holds the earlier versions and their reasons. An agent reads the history only when it needs it, with the [`trace-decision`](.agents/skills/trace-decision/SKILL.md) skill.

## Compared with ADR

An architecture decision record (ADR) keeps each decision in its own file. This template keeps each decision in a commit.

| Question | ADR | commit-decision-record |
|---|---|---|
| Where is the reason? | One file for each decision, for example in `docs/adr/` | The message of the commit that brings the change into `main`. It holds the PR body (see [Landing commit message in CONTRIBUTING.md](CONTRIBUTING.md#landing-commit-message)) |
| Where is the context of a decision? | A Context section that the author writes | The repository at the commit shows the code and docs at that time. The commit message gives the reason and the facts that the diff does not show (see [Message format in CONTRIBUTING.md](CONTRIBUTING.md#message-format)) |
| Where is the current decision? | Follow the chain of ADRs. One ADR can supersede or amend another | The docs. They show only the current state |
| Which docs must a change of a decision update? | The docs that describe the behavior and a new ADR file. For an overturned decision, also the old ADR, which gets a superseded mark | The docs that describe the behavior. The reason goes into the commit message, which the change needs anyway |
| What does an AI agent read? | All ADRs in the repository, also the superseded ones | Only the current docs. The [`trace-decision`](.agents/skills/trace-decision/SKILL.md) skill searches history when it is needed |
| How does code point to its decision? | A link that somebody adds by hand | A comment next to the code links the design section. Without a comment link, the [`trace-decision`](.agents/skills/trace-decision/SKILL.md) skill goes from the lines to their commits |
| Can the record and the change get out of step? | Yes. The ADR is a separate file | No. The reason is in the same commit as the change |

The full list of rejected approaches is in [Rejected approaches in docs/doc-rules.md](docs/doc-rules.md#rejected-approaches).

## Who it is for

Use this template if:

- AI coding agents work in the repository: they write, change or review code, with or without people.
- You want to keep the reason for each decision, and you do not want to spend time on separate records.

Use ADRs if people must read the decisions without Git, for example on a website for stakeholders.

## Use the template

[`docs/template.md`](docs/template.md) gives the steps to:

- [Set up a repository from the template](docs/template.md#quick-start).
- [Add the template to an existing repository](docs/template.md#add-to-an-existing-repository).
- [Take later template changes into a repository](docs/template.md#update-from-the-template).

## Contents

The template gives:

- `AGENTS.md`: hard conventions for AI assistants, and pointers to the docs and skills.
- `CONTRIBUTING.md`: the formats and rules for commits, pull requests (PRs) and issues.
- `docs/doc-rules.md`: what to document, where, and how to write it.
- `docs/template.md`: the steps to set up a repository from the template, to add the template to an existing repository and to take later template changes.
- `docs/development.md`: setup, build, test, CI and branch protection.
- `docs/design/`: the design goals and the glossary.
- `SECURITY.md`: how to report a vulnerability.
- `THIRD_PARTY_NOTICES.md`: the license of the files that came from the template. Keep it with each file that you copy from the template.
- `.agents/skills/`: procedures for AI assistants (commit, PR, reviews, decision history, template update).
- `.github/`: issue templates, the PR template, the CI workflow and an optional check of the PR body (`pr-description.yml`).
- `.github/rulesets/main.json` and `.githooks/pre-push`: two methods to protect `main`. A project keeps one of them.
- `.template-source`: the template commit that the repository is based on, and the template paths that the repository moved or does not take.
