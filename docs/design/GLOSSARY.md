# Glossary

Terms that two or more files use with one meaning, and their names in code. Names in [Writing style in docs/doc-rules.md](../doc-rules.md#writing-style) says which terms go here.

<!-- TEMPLATE: Keep the terms of the template. Add one row for each term of the project. -->

| Term | Code name | Meaning |
|---|---|---|
| Act on | — | A group of findings: the change must not merge before the author fixes them. Examples are a bug, a broken rule and docs that do not agree with code. |
| candidate pull request | — | A pull request that `tools/trace-decision/collect.mjs` found for a commit but could not confirm. Its evidence can be about a different change. |
| comment for the reviewer | — | The comment that the author of a PR adds after opening it. [Pull requests in CONTRIBUTING.md](../../CONTRIBUTING.md#pull-requests) gives its content. |
| Consider | — | A group of findings: the problem is real, but the user decides if the fix is worth the work. The finding gives the trade-off. |
| cost | — | A downside that the chosen option keeps and that the decision maker accepts. A `Cost` line gives it. |
| decision maker | — | The person who made the choice that a text records, for example the author of an issue, or the person who gives an agent the choice in a conversation. |
| depth | — | The quantity of behavior behind the interface of a module. Deep: small interface, much behavior. Shallow: the interface is almost as large as the implementation. |
| design doc | — | A doc in `docs/design/`. |
| design doc diff | — | The part of the diff of a commit or a pull request in `docs/design/`. `tools/trace-decision/collect.mjs` prints it. |
| design goal | — | A goal in [docs/design/goals.md](goals.md). No change can break it, and only the maintainer can change it. |
| field | — | A named part of the reason in a landing commit message: `Why`, `Rejected`, `Cost` or `Evidence`. [Message format in CONTRIBUTING.md](../../CONTRIBUTING.md#message-format) gives them. |
| `<field>` line | — | One line of a field, for example a `Rejected` line. `Rejected` and `Cost` have one line for each rejected option or cost. |
| finding | — | A problem that a review reports, with its `file:line`, its evidence and the rule that it breaks, if any. |
| first-parent line | `firstParent` | The commits that you reach from the default branch when you follow only the first parent of each commit. |
| goal | — | An effect that a replacement means must still give. |
| interface | — | All that a caller of a module must know: types, invariants, call order, errors, settings. |
| landing commit | `landing` | A commit on the first-parent line of the default branch. The merge of a PR makes it (see [Landing commit message in CONTRIBUTING.md](../../CONTRIBUTING.md#landing-commit-message)). |
| maintainer | — | The person who owns the repository. The maintainer merges PRs, changes design goals and decides when docs and code do not agree. |
| means | — | A rule, a step, a setting, code or a goal that gives a goal. |
| module | — | A thing with an interface and an implementation: a function, a class, a project. |
| overturn | — | To make a decision that replaces an earlier decision. The earlier decision is then an overturned decision. |
| rejected option | — | An option that the decision maker did not take, with the reason. A `Rejected` line or a Rejected approaches table gives it. |
| remote action | — | An action that changes something outside the local clone, for example a push, a merge or a GitHub comment. |
| seam | — | The place where the interface of a module is. You can change behavior there and not edit the callers. |
| source mark | — | The mark at the end of a statement of a reason that names its source. [Sources of the reason in CONTRIBUTING.md](../../CONTRIBUTING.md#sources-of-the-reason) gives the marks. |
| status line | `status` | A line `--- <source>: <status>` in the output of `tools/trace-decision/collect.mjs`. It says if the script read the source. The `--help` of the script gives the statuses. |
