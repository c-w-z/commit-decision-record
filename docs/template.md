# Set up and update a repository from the template

This file gives the steps to set up a repository from the template, to add the template to an existing repository, and to take later template changes.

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

   If you added the template to an existing repository, the script in [Add to an existing repository](#add-to-an-existing-repository) already wrote the hash.

   To find the places that remain, run:

   ```sh
   git grep -n --untracked -e '{{' -e 'TEMPLATE:' -- ':!docs/template.md'
   ```

   Act only on a match that is a placeholder of the table or a `TEMPLATE:` comment. The output has other matches, for example the `${{ }}` expressions in the workflows of GitHub Actions.

3. Do the other setup steps.

<details>
<summary>Other setup steps: CI, labels, merge settings, branch protection, security, README, license</summary>

1. In `.github/workflows/ci.yml`, remove the comment marks from the `build-and-test` job. Add the setup step for your language. Add `build-and-test` to `required_status_checks` in `.github/rulesets/main.json`.

   Optional: `.github/workflows/pr-description.yml` fails when the PR body has no `## Summary` section with text. The PR body becomes the commit message, and people often leave it empty. In a project where people write most PRs, add `pr-description` to `required_status_checks`. To drop the check, first remove `pr-description` from `required_status_checks` if you added it, and apply the ruleset again (see [Ruleset in docs/development.md](development.md#ruleset)). GitHub waits for each required check, also when no workflow reports it. Then delete the workflow and `tools/pr-description/`. `git grep -n pr-description` then lists the text that still names them. Remove that text too.

2. Rename the default labels and create the other labels that the issue templates use:

   ```sh
   gh label edit bug --name type/bug --description "Something does not work as designed"
   gh label edit enhancement --name type/feature --description "A new feature or an improvement"
   gh label create type/refactor --description "A code change that does not change behavior"
   gh label edit documentation --name type/documentation --description "A doc or a comment is wrong, unclear or missing"
   gh label create type/ci --description "A problem with CI or a check"
   ```

3. Set how PRs merge. Follow Merge settings in [docs/development.md](development.md#merge-settings).

4. Choose how to protect `main`. Follow the `TEMPLATE:` comment in Branch protection in `docs/development.md`, then do the steps of the method that you keep:
   - Public repo, or private repo on a paid GitHub plan: use the ruleset.
   - Private repo on GitHub Free: use the Git hook. GitHub Free does not enforce rulesets in private repos.
5. Set up private vulnerability reporting:
   - For a public repository, enable **Private vulnerability reporting** in **Settings** → **Advanced Security**.
   - If the feature is unavailable, replace the reporting instructions in [`SECURITY.md`](../SECURITY.md) with a private contact method.
6. Replace `README.md` with the usage docs of your project (see Where to write in [docs/doc-rules.md](doc-rules.md)).
7. Replace `LICENSE` if your project uses a different license or copyright holder. Keep `THIRD_PARTY_NOTICES.md`. It holds the license of the files that came from the template.
8. Choose the languages of the project. See [Languages](#languages).

</details>

## Languages

All text of the template is in English. To use another language for some text, do these steps:

1. In Languages in [docs/doc-rules.md](doc-rules.md#writing-style), replace the line with the `TEMPLATE:` comment. Give the language of each type of text, for example design docs, `README.md`, PRs, issues and commits.
   - PRs and landing commits have one language. The merge copies the PR title and body into the landing commit, and the maintainer does not rewrite them (see [Landing commit message in CONTRIBUTING.md](../CONTRIBUTING.md#landing-commit-message)).
   - The commits inside a PR can have a different language.
2. Keep `AGENTS.md`, the skills, `CONTRIBUTING.md` and `docs/doc-rules.md` in English. A template update merges the template changes into them. A translated file can conflict when a template update changes the same lines.
3. If PRs use another language, translate the text that readers see in `.github/pull_request_template.md`. Keep these in English:
   - The `##` headings. [Message format in CONTRIBUTING.md](../CONTRIBUTING.md#message-format) gives them, and the `pr-description` check finds `## Summary` by its text.
   - GitHub closing keywords, for example `Closes` in `Closes #12`. GitHub recognizes only the English keywords.
4. If issues use another language, translate the text that readers see in `.github/ISSUE_TEMPLATE/`. This includes the name and the description of each issue form in the issue template chooser. Keep in English the label names in the issue forms. The setup step for labels creates them.
5. When you translate a doc, keep each heading that an English file names in text, for example CI in `docs/development.md`. The `markdown-links` check finds only a broken link, not a broken name in text.

## Add to an existing repository

Do these steps in the root of the existing repository. Then do Quick start steps 2 and 3, with these changes:

- If the repository had a `README.md` before step 2 below, skip the step that replaces `README.md`. Step 3 below keeps the README of the repository.
- Before you change a GitHub setting, for example the merge settings or the labels, compare it with the current setting of the repository. If they do not agree, stop. Ask the user which one to keep.

Keep all files of one template commit. The files refer to each other. For example, `AGENTS.md` sends readers to `docs/doc-rules.md` and to the skills, and the skills refer to sections of `CONTRIBUTING.md`.

The update script adds the template files. [Update from the template](#update-from-the-template) gives what the script needs.

1. Commit or stash the changes to tracked files.
2. Fetch the template and run the update script with `--no-base`:

   ```sh
   git fetch https://github.com/c-w-z/commit-decision-record.git main &&
     script_dir=$(mktemp -d) &&
     git show FETCH_HEAD:tools/update-template/update.mjs > "$script_dir/update.mjs" &&
     node "$script_dir/update.mjs" --no-base FETCH_HEAD
   ```

3. Merge each path that the report lists as not merged:
   - `README.md` and `LICENSE`: keep the file of the repository.
   - `THIRD_PARTY_NOTICES.md`: keep the file of the repository. Add the section of the template file to it. This section holds the license of the files that came from the template.
   - `.github/pull_request_template.md`: use the template file. The PR body becomes the landing commit message, so it must have the template format (see [Message format in CONTRIBUTING.md](../CONTRIBUTING.md#message-format)).
   - A template file with `TEMPLATE:` comments: use the template file. Move the content of the repository file into its `TEMPLATE:` sections. If some content fits no `TEMPLATE:` section, for example a `schedule` trigger in `.github/workflows/ci.yml`, stop. Ask the user where to keep it.
   - `.gitignore`, `.gitattributes` and `.editorconfig`: keep the file of the repository. Add the lines of the template file that it does not have.
   - Another file: use the template file. If the file of the repository has other content, stop. Ask the user which one to keep.
   - If a rule or a setting of the repository does not agree with the template, stop. Ask the user which one to keep.
4. Do not change the wording of the template text. Change only the placeholders and the `TEMPLATE:` sections, and the text that a setup step names. Write the rules of your project in the `TEMPLATE:` sections. A later template update merges the template changes into your files (see [Update from the template](#update-from-the-template)). A line that you reword can conflict when the template changes it.

## Update from the template

The update script merges the template changes since the commit in `.template-source` into your files. It keeps the changes of your setup. It needs Git 2.40 or later and [Node.js](https://nodejs.org/). An AI assistant can do these steps with the [`update-template`](../.agents/skills/update-template/SKILL.md) skill.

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
