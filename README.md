# commit-decision-record

A GitHub template repository for projects that people and AI coding agents build together. The docs show only the current decisions. The reason for each decision is in the commit that makes it.

> [!WARNING]
> This template is new and changes often. A change can remove or replace a rule, a check or a setup step. A repo that you make from the template does not get later changes ([#18](https://github.com/c-w-z/commit-decision-record/issues/18)). Note the commit that you copied. Before you take a later change, read the PRs that have `!` after the type in the title, for example `docs!:`.

## The problem

Code shows what a project does. It does not show why. Without the reason, a person or an AI agent can change a decision and break what it protected. An agent can also propose an option that the team rejected before.

A decision record keeps the reason. Records in separate files have two common problems:

- Old records stay in the repository. An AI agent searches the repository and reads them too, so it can act on an overturned decision.
- A record is one more step after the change. People skip it, or the record gets out of step with the code.

This template keeps each reason in the commit that makes the change. The docs show only the current state.

## How it works

### A commit holds its reason

An excerpt of a real commit from this repo, [80dc651](https://github.com/c-w-z/commit-decision-record/commit/80dc651). It shows two of the decision fields:

```text
docs: add a Cost field for the accepted downsides of a decision

Rejected: Name the field `Consequences` as in ADR templates — ADR consequences include the benefits too, and these overlap Why.
Cost: The writer of a commit message checks one more field.
```

[Message format in CONTRIBUTING.md](CONTRIBUTING.md#message-format) gives all decision fields. A PR body gives the same fields in its Why section, and the body becomes the message of the commit on `main`.

### An agent finds the reason in Git history

Ask an agent: "Why do commit messages have no `Status` field, as ADRs do?" The rules in CONTRIBUTING.md and docs/ do not answer it. The [`trace-decision`](.agents/skills/trace-decision/SKILL.md) skill reads the current docs first, then searches the history and cites each source. [A real report](https://github.com/c-w-z/commit-decision-record/issues/37#issuecomment-7267583468) answers the question from commit [80dc651](https://github.com/c-w-z/commit-decision-record/commit/80dc651) and gives its date. It also marks one point as an inference, and says that the commit behind that point is later than 80dc651.

### The docs show only the current state

When a commit changes a decision, it also changes the affected docs. When a PR overturns a decision, its body names the old decision in a `## Supersedes` section, and the body goes into the commit on `main`. One exception: a merge commit of several PRs of a stack in one operation holds only the body of the top PR. The old reason stays only in Git history. An agent reads the history only when it needs it (see [History in CONTRIBUTING.md](CONTRIBUTING.md#history)).

## Compared with ADR

An architecture decision record (ADR) keeps each decision in its own file. This template keeps each decision in a commit.

| Question | ADR | commit-decision-record |
|---|---|---|
| Where is the reason? | One file for each decision, for example in `docs/adr/` | The message of the commit that brings the change into `main`. It holds the PR body (see [Pull requests in CONTRIBUTING.md](CONTRIBUTING.md#pull-requests)) |
| Where is the context of a decision? | A Context section that the author writes | The repository at the commit shows the code and docs at that time. The commit message gives the reason and the facts that the diff does not show (see [Message format in CONTRIBUTING.md](CONTRIBUTING.md#message-format)) |
| Where is the current decision? | Follow the chain of ADRs. One ADR can supersede or amend another | The docs. They show only the current state |
| Which docs must a change of a decision update? | The docs that describe the behavior, and a new ADR file | The docs that describe the behavior. The reason goes into the commit message, which the change needs anyway |
| What happens when a decision is overturned? | A new ADR. The old ADR is marked superseded and stays in the repository | A PR whose body has a `## Supersedes` section. The docs change to the new decision. The old reason stays only in Git history |
| What does an AI agent read? | All ADRs in the repository, also the superseded ones | Only the current docs. The `trace-decision` skill searches history when it is needed ([History in CONTRIBUTING.md](CONTRIBUTING.md#history)) |
| How does code point to its decision? | A link that somebody adds by hand | A comment next to the code links the design section. Without a comment link, the [`trace-decision`](.agents/skills/trace-decision/SKILL.md) skill goes from the lines to their commits |
| Can the record and the change get out of step? | Yes. The ADR is a separate file | No. The reason is in the same commit as the change |

The full list of rejected approaches is in [Rejected approaches in docs/doc-rules.md](docs/doc-rules.md#rejected-approaches).

## Who it is for

Use this template if:

- AI coding agents work in the repository: they write, change or review code, with or without people.
- You want to keep the reason for each decision, and you do not want to spend time on separate records.

Use ADRs if people must read the decisions without Git, for example on a website for stakeholders.

## Quick start

1. On GitHub, click **Use this template** and make a new repository. Clone it.
2. Replace each placeholder in the table. Then delete the `TEMPLATE:` comments after you fill their sections.

   | Placeholder | Value |
   |---|---|
   | `{{PROJECT_NAME}}` | The display name of the project |
   | `{{OWNER}}` | The GitHub user or organization that owns the repository |
   | `{{REPO}}` | The repository name |
   | `{{BUILD_COMMAND}}` | The command that builds the project |
   | `{{TEST_COMMAND}}` | The command that runs the tests |

   To find the places that remain, run:

   ```sh
   git grep -n -e '{{' -e 'TEMPLATE:' -- ':!README.md'
   ```

3. Do the other setup steps.

<details>
<summary>Other setup steps: CI, labels, merge settings, branch protection, security, README, license</summary>

1. In `.github/workflows/ci.yml`, remove the comment marks from the `build-and-test` job. Add the setup step for your language. Add `build-and-test` to `required_status_checks` in `.github/rulesets/main.json`.

   Optional: `.github/workflows/pr-description.yml` fails when the PR body gives no reason. The PR body becomes the commit message, and people often leave it empty. In a project where people write most PRs, add `pr-description` to `required_status_checks`. To drop the check, first remove `pr-description` from `required_status_checks` if you added it, and apply the ruleset again (see [Ruleset in docs/development.md](docs/development.md#ruleset)). GitHub waits for each required check, also when no workflow reports it. Then delete the workflow and `tools/pr-description/`. `git grep -n pr-description` then lists the text that still names them. Remove that text too.

2. Make the labels that the issue templates use:

   ```sh
   gh label create type/bug --description "Something does not work as designed"
   gh label create type/feature --description "A new feature or an improvement"
   gh label create type/refactor --description "A code change that does not change behavior"
   gh label create type/documentation --description "A doc or a comment is wrong, unclear or missing"
   gh label create type/ci --description "A problem with CI or a check"
   ```

3. Set how PRs merge. Follow Merge settings in [docs/development.md](docs/development.md#merge-settings).

4. Choose how to protect `main`. Follow the `TEMPLATE:` comment in Branch protection in `docs/development.md`, then do the steps of the method that you keep:
   - Public repo, or private repo on a paid GitHub plan: use the ruleset.
   - Private repo on GitHub Free: use the Git hook. GitHub Free does not enforce rulesets in private repos.
5. Set up private vulnerability reporting:
   - For a public repository, enable **Private vulnerability reporting** in **Settings** → **Advanced Security**.
   - If the feature is unavailable, replace the reporting instructions in [`SECURITY.md`](SECURITY.md) with a private contact method.
6. Replace this README with the usage docs of your project (see Where to write in [docs/doc-rules.md](docs/doc-rules.md)).
7. Replace `LICENSE` if your project uses a different license or copyright holder.

</details>

## Contents

The template gives:

- `AGENTS.md`: hard conventions for AI assistants, and pointers to the docs and skills.
- `CONTRIBUTING.md`: the formats and rules for commits, pull requests (PRs) and issues.
- `docs/doc-rules.md`: what to document, where, and how to write it.
- `docs/development.md`: setup, build, test, CI and branch protection.
- `docs/design/`: the design rules, the glossary and the architecture.
- `SECURITY.md`: how to report a vulnerability.
- `.agents/skills/`: procedures for AI assistants (commit, PR, reviews, decision history).
- `.github/`: issue templates, the PR template, the CI workflow and an optional check of the PR body (`pr-description.yml`).
- `.github/rulesets/main.json` and `.githooks/pre-push`: two methods to protect `main`. A project keeps one of them.
