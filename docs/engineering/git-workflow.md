# Git & AI-Assisted Engineering Workflow

Every engineering task and PR in GymFlow must follow this standardized workflow.

## Standard Task Lifecycle (16-Step Protocol)
1. Read [`AGENTS.md`](../../AGENTS.md) at repo root.
2. Read the domain documentation under `docs/` relevant to your change.
3. Read [`agent-progress.md`](../../agent-progress.md) and [`feature_list.json`](../../feature_list.json).
4. Inspect Git state: `git status && git branch -a && git log -n 5 --oneline`.
5. Read the relevant implementation files before proposing edits.
6. Identify the smallest coherent, non-patch change that addresses root cause.
7. Create a dedicated feature branch off the latest merged `main` (`git checkout main && git pull origin main && git checkout -b <type>/<scope>`).
8. Implement one coherent task without unrelated edits.
9. Add or update targeted automated tests covering both happy paths and failure/regression cases.
10. Run applicable checks (`npx tsc --noEmit`, `npm run lint`, `npx prisma validate --config=prisma7.config.ts`, tests, `npm run build`).
11. Review `git diff` line by line to confirm minimal scope, zero secrets, and layer compliance.
12. Update `docs/` if architecture, APIs, env vars, or workflows changed.
13. Update [`agent-progress.md`](../../agent-progress.md) and [`feature_list.json`](../../feature_list.json).
14. Commit with a clear conventional commit message (`feat(...)`, `fix(...)`, `refactor(...)`, `chore(...)`, `ci(...)`, `docs(...)`).
15. Push branch cleanly to `origin`.
16. Open a PR summarizing changes, architectural impact, and exact observed test/build outputs.

## Branch & PR Rules
- **Naming**: `feat/<topic>`, `fix/<topic>`, `refactor/<topic>`, `chore/<topic>`, `ci/<topic>`, `docs/<topic>`.
- **Isolation**: Never develop directly on `main`. One focused concern per PR.
- **No Auto-Merge**: Human review + automated PR checks (`ci.yml` + Devin review) must pass before merging to `main`.
- **Clean Up Branches**: Delete merged local/remote feature branches periodically so stale branches do not accumulate.
- **Environment Note**: Local Windows shell currently lacks `gh` (GitHub CLI); push branch with `git push -u origin <branch>` and create the PR via GitHub UI or browser workflow.
