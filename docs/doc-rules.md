# Doc rules

This file says how the docs, comments and agent instructions of this repo share the work, and how to write them. People and AI assistants follow it. The rules for commits, PRs and issues are in [CONTRIBUTING.md](../CONTRIBUTING.md). Design docs are in `docs/design/`.

## When to write

Write a doc, a section or a procedure only when all four conditions are true:

1. **The problem that it prevents is real.** The problem occurred, or it will occur soon. "Large projects do this" is not a reason.
2. **Somebody will update it.** It has a clear location and an event that forces an update, for example a code change that always shows it. A doc that nobody updates becomes a false truth. That is worse than no doc.
3. **It costs less to maintain than the damage that it prevents.** A small team with AI assistants has a higher threshold than a large team.
4. **No tool can do it.** If the compiler, project references, tests or CI can enforce a rule, let the tool do it. Do not write it as text.

## Where to write

Each fact has one source. Put the source where a change to the fact always touches it.

| Type | Location | Reader | Write | Do not write |
|---|---|---|---|---|
| Design goals | [Design goals](design/goals.md) | All | The goals that many rules, steps and settings serve, and that no change can break | The rules, steps and settings that give a goal, how they are enforced, details of mechanisms |
| Design | `docs/design/` | Contributors | Mechanisms, decisions, current reasons, accepted costs, rejected options | Methods, fields, call sequences |
| Glossary | [Glossary](design/GLOSSARY.md) | All | Shared terms (see [Names](#writing-style)), their code names, and in one sentence what each term is | Cases, exceptions and mechanisms: point to the file that gives them |
| Usage | `README.md` | Users | — | Architecture, development process |
| Template setup and update | [Template setup and update](template.md) | Maintainers of a repository from the template, and AI | The steps to set up the repository, to add the template to an existing repository and to take later template changes | Parameters of the update script (its `--help` gives them) |
| Development | `docs/development.md` | Contributors and AI | What a contributor must do by hand: complete commands to build, run and check, the folder map, how to reproduce and fix a failed CI job, the branch protection setup | Design reasons, content that a config file or script already gives, behavior that tools handle automatically |
| Parameters | The `--help` text of programs and scripts | Contributors and AI | What each parameter does, its default value, examples | — |
| Contribution rules | `CONTRIBUTING.md` | Contributors and AI | Formats and procedures for commits, PRs and issues, the checks before a commit, and why its rules reject other options (Rejected approaches) | How to write docs (this file) |
| Security policy | `SECURITY.md` | People who report a security problem | Supported versions, the private channel, what to include, the scope | Details of vulnerabilities |
| Comments | Code | People who change that code | Why the code is so, invariants, limits, workarounds for problems in other software | Progress, design reasons across modules (link the design doc) |
| Agent instructions | `AGENTS.md` | AI | Hard conventions, which doc to read first for each task, where the skills are | Procedure steps (skills), architecture (development doc), the full content of this file (point to the section) |
| Skills | `.agents/skills/` | AI | Procedures that repeat, have fixed steps, and fail silently when a step is missing | Rules and background knowledge, content of `AGENTS.md` |

<!-- TEMPLATE: Add rows for project-specific sources, for example data files that hold the official values. -->

To find where a fact goes, ask these questions in this order:

1. Can a reader see it in the code in one minute? Then do not write it.
2. Is it about one part of the code only, and does it change with that code? Then write a comment.
3. Is it a reason or a decision? Then write it in one of these places:
   - Why a rule of `CONTRIBUTING.md` or this file rejects an option: the Rejected approaches of that file.
   - Another reason for a rule of these files: next to the rule.
   - Any other reason or decision: a design doc.
   - A decision to change nothing has no diff. Write it as a rejected option in the doc of the area.
4. Is it how to do something? Then put it in the usage doc, the development doc, the parameter help or a skill, by reader.

Only `--help` and the commented examples in config files give the full list of parameters and settings. The usage doc and the development doc give the complete command for a task. When they need a list, they point to `--help` or the config file.

Each section of the development doc answers "when must a contributor do what". If a section cannot answer this, it does not go into the development doc:

- For content that a config file or script already gives, for example triggers, check rules, package lists or groups, point to that file.
- Write behavior that tools handle automatically, with no action from the contributor, as a comment in the config file.
- Write the reason for a setting as a config comment or in a design doc, in the order above.

Write the design goals as a mermaid graph with an edge from a goal to each goal that it serves. Put each goal into the subgraph of the outcome that it describes (see [Design goals](design/goals.md)). State a goal as the effect on a reader or a user, not as a property of a means. To find the goal of a means, ask: if this means were impossible, what would you still want?

Text for AI assistants has layers by the time that the assistant loads it. A lower layer does not repeat a higher layer:

1. **Tools**: Do not write what the compiler, project references, Git hooks or CI enforce.
2. **`AGENTS.md`**: AI assistants read it every time. Skills do not repeat it.
3. **This file and `CONTRIBUTING.md`**: AI assistants read them only when they write or review a doc, a comment, a commit message, a PR or an issue. `AGENTS.md` and skills point to their sections and do not copy them. Each use of a section gets its pointer in one layer:
   - Use at an event that can occur in any task, for example a commit or text for outside readers: `AGENTS.md` points to the section once and names the event. Skills do not repeat the pointer for that event.
   - Any other use, for example the check of a PR in a review: the skill whose procedure uses the section points to it at the step that uses it.
4. **Skills**: AI assistants read a skill only when its condition is true. A skill gives only the steps of its procedure.

## Precedence

1. [Design goals](design/goals.md)
2. The design docs in `docs/design/`

<!-- TEMPLATE: Add levels if you have them, for example "Data files are the source for values" or a plan doc. -->

The goals of all subgraphs in [Design goals](design/goals.md) are at level 1. If two design goals do not agree, do not choose one. Stop and ask the maintainer.

Only the maintainer can decide to change a design goal. If a doc and the code do not agree, do not choose a side. Stop and ask the maintainer. After the maintainer decides, correct the wrong side.

## Writing style

- **Current state only**: Write the current decisions, reasons and evidence. Do not write how they changed, for example "removed", "changed to", "no longer" or "originally". Old content in a doc goes into the context of AI assistants. Git holds the history.
- **Rejected options**: Keep only options that somebody can still propose under the current conditions, with the reason. Delete options that are no longer relevant.
- **Scope of reasons**: State the conditions that limit a reason. Do not use a reason that applies to only one project to justify a rule for several projects.
- **Evidence**: For a measurement or a check, give the environment, the method and the numbers. Put them next to the decision.
- **Names**: Design docs can name folders, projects and files to show where a structure is.
  - Define a term with a meaning that differs from its everyday meaning. Also define a term that you choose from several terms for the same thing.
  - Put the definition where readers start the work that uses the term. A standalone file and a skill each have their own entry point. The files in a skill directory share the skill's entry point.
  - Use the [glossary](design/GLOSSARY.md) when readers at more than one entry point need the same definition. Put the term with related terms, after the terms that its definition uses.
  - Write each term as its definition gives it.
- **Commands**:
  - Do not write a local path of any person.
  - In a doc for people, give complete commands that a reader can copy and run. Put other paths in a variable first. Use the variable in the commands after it.
- **Commands and scripts in skills**: The goal is that an AI assistant that follows a skill does not misjudge a result. The AI assistant knows how complete each result is, and whether the result answers its query.
  - A command can have a placeholder, for example `<hash>`. The AI assistant replaces it.
  - A command or a script must fail with an error when its input is wrong, for example a path that does not exist or a placeholder that stays.
  - A command can give a wrong or incomplete result and not say so. Do not handle such a case in the skill text. Handle it in a script with tests. If only one skill runs the script, put it and its tests in that skill's `scripts/` folder. Otherwise, put them in `tools/`. Examples of such text are an error branch, a check after the command, and a second run with other options.
- **Languages**:
  - Write `AGENTS.md`, the skills, `CONTRIBUTING.md` and this file in English. A template update merges the template changes into them. A translated file can conflict when an update changes the same lines.
  - Write code, comments, docs, commits, PRs and issues in English. <!-- TEMPLATE: To choose another language, see Languages in docs/template.md. -->
  - Keep a name in English when a tool or an English file finds it by its text. An example is a heading that a skill names. The `markdown-links` check finds a broken link, but not a broken name in text.
- **Format**: Use GitHub Markdown, so that every editor can read and write it.
  - Use lowercase English for file and folder names, with `-` between words, for example `doc-rules.md`. Keep conventional uppercase names, for example `README.md` and `GLOSSARY.md`.
  - Use relative links, for example `[Folders](development.md#folders)`. The anchor is the heading id that GitHub makes.
  - Use `![description](path)` for images.
  - Do not use syntax that only one editor knows, for example `[[wikilink]]` or `![[embed]]`. Do not add frontmatter to docs.
- **Sentences** (ASD-STE100):
  - One sentence gives one fact. One instruction gives one action.
  - Do not join sentences with a semicolon. Write two sentences.
  - Say who does what, for example "the program draws the frame". Use the active voice.
  - Use a list for three or more steps or conditions.
  - Use one term for one thing from start to end, as its definition gives it. Do not alternate synonyms.
  - Do not stack hedges, for example "may possibly help". State a fact directly. Keep one "can" or "possibly" for a fact that is not certain.
  - Do not use marketing adjectives, for example powerful, seamless or efficient. Give a number or a behavior. A doc that promotes the project, for example `README.md`, can use them.
  - One paragraph has one topic.
  - In English text, an instruction has 20 words or fewer. A description sentence has 25 words or fewer. The limits count English words.

## Rejected approaches

| Approach | Why not |
|---|---|
| ADR (one record for each decision, a new record when a decision is overturned) | ADRs keep history by design, so old decisions go into the context. The current reason is in the docs, and the changes are in the commits |
| A separate decision log folder that tools exclude from search | Exclusion depends on the search tool of each agent. One fact is then in three places: the doc, the commit and the log |
| Editor-specific vault settings and syntax | Not every contributor uses the same editor. A wikilink is not a link on GitHub. Standard Markdown works in every editor |
| Change proposals with an archive (for example OpenSpec) | The design docs are the specification. An archive keeps history |
| Process docs: plans, audits, logs, retrospectives | Git and the commits cover them. Write the cause of a bug that is not clear as a comment next to the fix |
| Commands that a reader can copy and run, also in skills | The AI assistant replaces the placeholders. The variables add lines, and they do not stop a command that ends with empty output |
