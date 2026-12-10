# {{PROJECT_NAME}} design goals

No change can break these goals. Only the maintainer can change a design goal. An edge goes from a goal to a goal that it serves.

<!-- TEMPLATE: Keep the goals of the template. Add the hub goals of the project. Where to write in `docs/doc-rules.md` says how to write them. -->

```mermaid
flowchart BT
  J[A reader can judge a decision before changing it]
  J1[A reader can find why it is as it is and which options were rejected] --> J
  J2[A reader can tell a reason that a source gives from a reason that the writer infers] --> J
  J3[A reader can tell a current decision from an overturned one] --> J
  R[A reader takes the right meaning from what they read]
  R1[A reader needs no context that only the writer had] --> R
  R2[Each word and sentence has one reading] --> R
  R3[An agent that follows a skill does not misjudge a result] --> R
  R1 --> J
  R2 --> J
  E[A reader spends as little reading as the other goals allow]
  E1[A reader reads only what the task needs] --> E
```
