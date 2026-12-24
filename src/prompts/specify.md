---
id: specify
name: amby.specify
description: Turn a feature idea into a spec — user stories, EARS requirements, acceptance criteria.
argument-hint: "<feature description>"
phase: specify
role: pm
reads: [.amby/constitution.md, .amby/config.json]
writes: [specs/NNN-slug/spec.md]
allowedTools: [read, write, edit]
---

Write a specification for: **$ARGUMENTS**

Context: read `@.amby/constitution.md` and the structure of `@.amby/templates/spec.md` only. Do not
read other specs.

1. Create the feature dir `specs/NNN-slug/` (next number, kebab-slug from the title) and write
   `spec.md` following `@.amby/templates/spec.md`. Use the single-line title in the indented YAML literal and heading. Then run
   `ambykit activity <feature> --agent=$AGENT --phase=specify` with the new number; ignore any error.
2. Define **user stories** (`US-#`): role / capability / benefit, why that priority, and an
   independent-test statement. Put each story's `priority` (P1/P2/P3), `status: draft` and
   `depends-on`/`blocked-by` in the frontmatter `stories:` list; the heading carries the title only.
3. Write **acceptance criteria** in Given/When/Then per story.
4. Write **functional requirements** (`FR-###`) in EARS notation (SHALL / WHEN / WHILE / IF-THEN /
   WHERE). Each must be testable.
5. Write measurable, tech-agnostic **success criteria** (`SC-###`).
6. **Capture WHAT/WHY only — no technology choices.** Flag every unknown inline as
   `[NEEDS CLARIFICATION: …]` instead of guessing.
7. If `.amby/config.json` has `"worktrees": true` and this is a git repo, run
   `ambykit worktree NNN-slug` (the only command to run) and tell the user to continue in
   `.worktrees/NNN-slug/`. Otherwise skip this step (say why if isolation was enabled but git is absent).

Keep it tight. Reference the constitution by principle number where relevant; don't restate it. Then run
`ambykit analyze` and fix any `file:line` error it reports for this spec.
