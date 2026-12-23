# Glossary

Definitions of shared terms and their names in code. See Names in [Writing style](../doc-rules.md#writing-style) for where to define a term.

<!-- TEMPLATE: Keep the sections of the template. Add a section for the terms of the project after them. -->

## Goals

| Term | Code name | Meaning |
|---|---|---|
| goal | — | An effect that you still want if you change how you get it. |
| means | — | A rule, a step, a setting, code or a goal that gives a goal. |
| design goal | — | A goal in [docs/design/goals.md](goals.md). |

## People

| Term | Code name | Meaning |
|---|---|---|
| decision maker | — | The person or the agent that made the choice that a text records. |

## Decision record

| Term | Code name | Meaning |
|---|---|---|
| first-parent line | `firstParent` | The commits that you reach from a ref when you follow only the first parent of each commit. |
| landing commit | `landing` | The commit on the first-parent line of the default branch that brought a commit into that branch. [Landing commit message in CONTRIBUTING.md](../../CONTRIBUTING.md#landing-commit-message) gives its message. |
| rejected option | — | An option that the decision maker did not take. |
| cost | — | A bad effect of an option. |
| statement | — | The part of a reason that one source supports: one sentence, or consecutive sentences in one paragraph or list item. |
| source mark | — | The mark at the end of a statement of a reason that names its source. [Sources of the reason in CONTRIBUTING.md](../../CONTRIBUTING.md#sources-of-the-reason) gives the marks. |

## Code structure

| Term | Code name | Meaning |
|---|---|---|
| module | — | A thing with an interface and an implementation: a function, a class, a project. |

## Reviews

| Term | Code name | Meaning |
|---|---|---|
| Act on | — | A group of findings that the author must fix before the change merges. |
| Consider | — | A group of findings whose fix the author decides on. |
