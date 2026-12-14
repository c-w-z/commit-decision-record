# commit-decision-record

A GitHub template repository for projects that people and AI coding agents build together. The docs show only the current decisions. The reason for each decision is in the commit that makes it.

> [!WARNING]
> This template is new and changes often. A change can remove or replace a rule, a check or a setup step. Record the commit that you copied in `.template-source` (see [Quick start](#quick-start)). To take later changes, see [Update from the template](#update-from-the-template).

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

## Quick start

1. On GitHub, click **Use this template** and make a new repository. Clone it. To add the template to a repository that exists, do the steps in [Add to an existing repository](#add-to-an-existing-repository) instead.
2. Replace each placeholder in the table. Then delete the `TEMPLATE:` comments after you fill their sections.

   | Placeholder | Value |
   |---|---|
   | `{{PROJECT_NAME}}` | The display name of the project |
   | `{{OWNER}}` | The GitHub user or organization that owns the repository |
   | `{{REPO}}` | The repository name |
   | `{{BUILD_COMMAND}}` | The command that builds the project |
   | `{{TEST_COMMAND}}` | The command that runs the tests |
   | `{{TEMPLATE_COMMIT}}` | The full hash of the template commit that the repository is based on, in `.template-source` |

   The first commit of a repository from **Use this template** has the same files as one template commit. To print the hash of that template commit, run:

   ```sh
   git fetch https://github.com/c-w-z/commit-decision-record.git main
   root_tree=$(git rev-parse "$(git rev-list --max-parents=0 HEAD)^{tree}")
   git log --first-parent --format='%H %T' FETCH_HEAD | awk -v tree="$root_tree" '$2 == tree { print $1; exit }'
   ```

   If you added the template to an existing repository, use the hash that step 1 of [Add to an existing repository](#add-to-an-existing-repository) printed.

   To find the places that remain, run:

   ```sh
   git grep -n --untracked -e '{{' -e 'TEMPLATE:' -- ':!README.md'
   ```

3. Do the other setup steps.

<details>
<summary>Other setup steps: CI, labels, merge settings, branch protection, security, README, license</summary>

1. In `.github/workflows/ci.yml`, remove the comment marks from the `build-and-test` job. Add the setup step for your language. Add `build-and-test` to `required_status_checks` in `.github/rulesets/main.json`.

   Optional: `.github/workflows/pr-description.yml` fails when the PR body has no `## Summary` section with text. The PR body becomes the commit message, and people often leave it empty. In a project where people write most PRs, add `pr-description` to `required_status_checks`. To drop the check, first remove `pr-description` from `required_status_checks` if you added it, and apply the ruleset again (see [Ruleset in docs/development.md](docs/development.md#ruleset)). GitHub waits for each required check, also when no workflow reports it. Then delete the workflow and `tools/pr-description/`. `git grep -n pr-description` then lists the text that still names them. Remove that text too.

2. Rename the default labels and create the other labels that the issue templates use:

   ```sh
   gh label edit bug --name type/bug --description "Something does not work as designed"
   gh label edit enhancement --name type/feature --description "A new feature or an improvement"
   gh label create type/refactor --description "A code change that does not change behavior"
   gh label edit documentation --name type/documentation --description "A doc or a comment is wrong, unclear or missing"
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
7. Replace `LICENSE` if your project uses a different license or copyright holder. Keep `THIRD_PARTY_NOTICES.md`. It holds the license of the files that came from the template.

</details>

## Add to an existing repository

Do these steps in the root of the existing repository. Then do Quick start steps 2 and 3, with these changes:

- If the repository had a `README.md` before step 2 below, skip the step that replaces this README. Step 3 below keeps the README of the repository.
- Before you change a GitHub setting, for example the merge settings or the labels, compare it with the current setting of the repository. If they do not agree, stop. Ask the user which one to keep.

Copy all files of one template commit. The files refer to each other. For example, `AGENTS.md` sends readers to `docs/doc-rules.md` and to the skills, and the skills refer to sections of `CONTRIBUTING.md`.

1. Clone the template, and print the hash of its commit:

   ```sh
   template_dir=$(mktemp -d)
   git clone https://github.com/c-w-z/commit-decision-record.git "$template_dir"
   git -C "$template_dir" rev-parse HEAD
   ```

2. Copy each template file that the repository does not have. The loop prints the paths that the repository already has. It adds each executable template file, for example `.githooks/pre-push`, to Git with the executable mode. A plain `git add` on Windows stages mode `100644`, and Git on Linux then ignores the hook:

   ```sh
   git -C "$template_dir" ls-files -s | while read -r mode _ _ path; do
     if [ -e "$path" ]; then
       echo "exists: $path"
     else
       mkdir -p "$(dirname "$path")"
       cp "$template_dir/$path" "$path"
       if [ "$mode" = 100755 ]; then
         git add "$path"
         git update-index --chmod=+x "$path"
       fi
     fi
   done
   ```

3. Merge each path that the loop printed:
   - `README.md` and `LICENSE`: keep the file of the repository.
   - `THIRD_PARTY_NOTICES.md`: keep the file of the repository. Add the section of the template file to it. This section holds the license of the files that came from the template.
   - `.github/pull_request_template.md`: use the template file. The PR body becomes the landing commit message, so it must have the template format (see [Message format in CONTRIBUTING.md](CONTRIBUTING.md#message-format)).
   - A template file with `TEMPLATE:` comments: use the template file. Move the content of the repository file into its `TEMPLATE:` sections. If some content fits no `TEMPLATE:` section, for example a `schedule` trigger in `.github/workflows/ci.yml`, stop. Ask the user where to keep it.
   - `.gitignore`, `.gitattributes` and `.editorconfig`: keep the file of the repository. Add the lines of the template file that it does not have.
   - Another file: use the template file. If the file of the repository has other content, stop. Ask the user which one to keep.
   - If a rule or a setting of the repository does not agree with the template, stop. Ask the user which one to keep.
4. Do not change the wording of the template text. Change only the placeholders and the `TEMPLATE:` sections, and the text that a setup step names. Write the rules of your project in the `TEMPLATE:` sections. A later template update merges the template changes into your files (see [Update from the template](#update-from-the-template)). A line that you reword can conflict when the template changes it.

## Update from the template

The update script merges the template changes since the commit in `.template-source` into your files. It keeps the changes of your setup. It needs Git 2.40 or later and [Node.js](https://nodejs.org/).

1. Commit or stash the changes to tracked files.
2. Fetch the template, and run the script of the latest template commit:

   ```sh
   git fetch https://github.com/c-w-z/commit-decision-record.git main &&
     script_dir=$(mktemp -d) &&
     git show FETCH_HEAD:tools/update-template/update.mjs > "$script_dir/update.mjs" &&
     node "$script_dir/update.mjs" FETCH_HEAD
   ```

3. Read the report of the script. Resolve each conflict, then run `git add <path>`.
4. Do the steps of each breaking change in the report, for example a new label or a new required check.
5. Review the staged changes, and commit them in one commit. `.template-source` then records the new template commit.

The `[path]` sections of `.template-source` name the template files that your repository moved or does not take. The `--help` text of the script gives the settings and the rule for each path. To print it, run the command of step 2 with `--help` in place of `FETCH_HEAD`.

## Contents

The template gives:

- `AGENTS.md`: hard conventions for AI assistants, and pointers to the docs and skills.
- `CONTRIBUTING.md`: the formats and rules for commits, pull requests (PRs) and issues.
- `docs/doc-rules.md`: what to document, where, and how to write it.
- `docs/development.md`: setup, build, test, CI and branch protection.
- `docs/design/`: the design goals and the glossary.
- `SECURITY.md`: how to report a vulnerability.
- `THIRD_PARTY_NOTICES.md`: the license of the files that came from the template. Keep it with each file that you copy from the template.
- `.agents/skills/`: procedures for AI assistants (commit, PR, reviews, decision history).
- `.github/`: issue templates, the PR template, the CI workflow and an optional check of the PR body (`pr-description.yml`).
- `.github/rulesets/main.json` and `.githooks/pre-push`: two methods to protect `main`. A project keeps one of them.
- `.template-source`: the template commit that the repository is based on, and the template paths that the repository moved or does not take.
