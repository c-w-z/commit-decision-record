# Glossary

Terms that two or more files use with one meaning, and their names in code. Names in [Writing style in docs/doc-rules.md](../doc-rules.md#writing-style) says which terms go here.

<!-- TEMPLATE: Keep the sections of the template. Add a section for the terms of the project after them. -->

## Goals

| Term | Code name | Meaning |
|---|---|---|
| goal | — | An effect that a replacement means must still give. |
| means | — | A rule, a step, a setting, code or a goal that gives a goal. |
| hub goal | — | A goal that many rules, steps and settings serve. |
| design goal | — | A hub goal in [docs/design/goals.md](goals.md). |

## Decision record

| Term | Code name | Meaning |
|---|---|---|
| design doc | — | A doc that the Design row of [Where to write in docs/doc-rules.md](../doc-rules.md#where-to-write) gives. |
| landing commit | `landing` | A commit on the first-parent line of the default branch: the merge commit or the squash commit of a PR, or a commit pushed directly (see [Landing commit message in CONTRIBUTING.md](../../CONTRIBUTING.md#landing-commit-message)). The landing commit of a commit is the commit itself when it is on that line, or else the merge commit on that line that brought it in. |
| first-parent line | `firstParent` | The commits that you reach from a ref when you follow only the first parent of each commit. |
| field | — | A named part of the reason in a landing commit message. [Message format in CONTRIBUTING.md](../../CONTRIBUTING.md#message-format) gives the fields. |
| `<field>` line | — | One line of a field, for example a `Rejected` line. |
| rejected option | — | An option that the decision maker did not take. |
| cost | — | A bad effect of the chosen option that the decision maker accepts. |
| source mark | — | The mark at the end of a statement of a reason that names its source. [Sources of the reason in CONTRIBUTING.md](../../CONTRIBUTING.md#sources-of-the-reason) gives the marks. |
| overturn | — | To make a decision that replaces an earlier decision. The earlier decision is then an overturned decision. |

## People and actions

| Term | Code name | Meaning |
|---|---|---|
| maintainer | — | The person who owns the repository. |
| decision maker | — | The person who made the choice that a text records, or the agent that made it with no person in the session. For example, the author of an issue, or the person who gives an agent the choice in a conversation. |
| remote action | — | An action that changes something outside the local clone, for example a push, a merge or a GitHub comment. |
| comment for the reviewer | — | A comment on a PR for its reviewer. [Pull requests in CONTRIBUTING.md](../../CONTRIBUTING.md#pull-requests) says what it holds. |

## Code structure

| Term | Code name | Meaning |
|---|---|---|
| module | — | A thing with an interface and an implementation: a function, a class, a project. |
| interface | — | All that a caller of a module must know: types, invariants, call order, errors, settings. |
| seam | — | The place where the interface of a module is. You can change behavior there and not edit the callers. |
| depth | — | The quantity of behavior behind the interface of a module. Deep: small interface, much behavior. Shallow: the interface is almost as large as the implementation. |

## Reviews

| Term | Code name | Meaning |
|---|---|---|
| finding | — | A problem that a review reports. |
| Act on | — | A group of findings: the change must not merge before the author fixes them. Examples are a bug, a broken rule and docs that do not agree with code. |
| Consider | — | A group of findings: the problem is real, but the user decides if the fix is worth the work. The finding gives the trade-off. |

## Output of trace-decision

| Term | Code name | Meaning |
|---|---|---|
| status line | `status` | A line in the output of `tools/trace-decision/collect.mjs` that says if the script read a source. The `--help` of the script gives its format and the statuses. |
| candidate pull request | — | A pull request that `tools/trace-decision/collect.mjs` found for a commit but could not confirm. The `--help` of the script gives its block. |
| design doc diff | — | The part of the diff of a commit or a pull request in `docs/design/`, which `tools/trace-decision/collect.mjs` prints. The `--help` of the script gives where. |
