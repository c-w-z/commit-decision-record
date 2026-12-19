# {{PROJECT_NAME}} design goals

No change can break these goals. [Precedence in docs/doc-rules.md](../doc-rules.md#precedence) says who can change a goal. An edge goes from a goal to a goal that it serves.

Each goal is in the subgraph of the outcome that it describes:

- **Product**: an outcome of using what the project ships.
- **Work on the repo**: an outcome of reading, changing or maintaining the repo.

An edge can go from a goal in one subgraph to a goal in the other subgraph.

<!-- TEMPLATE: Keep the goals in the Work on the repo subgraph. Add a `subgraph P[Product]` with the design goals of the product, and add the other goals of the project to the subgraph of the outcome that they describe. Where to write in `docs/doc-rules.md` says how to write them. -->

```mermaid
flowchart BT
  subgraph W[Work on the repo]
    J[A reader can judge a decision before changing it]
    J1[A reader can find the current decision behind something: its reason and the options that it rejected] --> J
    J2[A reader knows the source of each reason] --> J
    R[A reader takes the right meaning from what they read]
    R1[A reader needs no context that only the writer had] --> R
    R2[Each word and sentence has one reading] --> R
    R3[An agent that follows a skill does not misjudge a result] --> R
    R1 --> J
    R2 --> J
    E[A reader spends as little reading as the other goals allow]
    E1[A reader reads only what the task needs] --> E
  end
```
