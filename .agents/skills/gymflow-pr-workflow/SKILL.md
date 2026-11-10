---
name: gymflow-pr-workflow
description: >-
  Use this skill before opening, finalizing, or merging a GymFlow pull request
  to run the composed 11-gate PR readiness pipeline, sync progress docs, and
  verify branch/commit hygiene.
---

# GymFlow PR Readiness & Merge Workflow

Follow this checklist whenever finishing a coding task or preparing a PR branch.

## Steps

1. **Confirm branch isolation**:
   Verify you are on a descriptive branch cut from `main` (`feat/*`, `fix/*`, `chore/*`, `refactor/*`, `ci/*`) and not directly on `main`:
   `git status && git branch --show-current`
2. **Format touched harness & module files** (when formatting changes exist):
   Run `npm run format:check`. If formatting fails, fix formatting on the touched files with `npx prettier --write <files>`.
3. **Execute full 11-gate PR readiness workflow**:
   `npm run pr-check`
   This runs Prettier format check, strict architecture check, code health, docs consistency, test DB safety audit, `tsc --noEmit`, ESLint, `prisma validate`, offline unit tests, `npm audit --omit=dev`, and `npm run build` ([`pr-readiness.ts`](../../../scripts/engineering/pr-readiness.ts)). Inspect detailed logs in `.harness-logs/` on failure.
4. **Run targeted isolated DB integration tests** (if DB, Prisma, webhook, or action logic changed):
   `npx tsx scripts/engineering/test-summary.ts --integration --match=test-pr`
   Wait for all reported assertions to pass before claiming verification.
5. **Update repository memory** (if feature/stage milestones changed):
   - Update [`feature_list.json`](../../../feature_list.json) (`verified` ONLY after passing tests cleanly).
   - Update [`agent-progress.md`](../../../agent-progress.md) with last verification scope and remaining follow-ups.
   - Re-run `npm run docs-check` after final doc edits.
6. **Commit cleanly**:
   Keep commits scoped cleanly and reference [`docs/engineering/git-workflow.md`](../../../docs/engineering/git-workflow.md).
