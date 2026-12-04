---
format: 2
feature: 001-demo
---

# Tasks — demo (v2 format; twin of ../../../folder-v1)

## Phase 2 — User story US-1  (priority: P1)

- [ ] [T012] [P] [US1] Docs for the feature
- [ ] [T013] [P] [US1] Docs test: `docs/x.md` states the rule
```yaml
files:
  T012: ["docs/"]
  T013: ["test/docs-x.test.ts"]
verify:
  check: "npm test"
```
