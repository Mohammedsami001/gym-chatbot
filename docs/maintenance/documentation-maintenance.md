# Documentation Maintenance & Context Strategy

## Version-Controlled Memory System
Every critical operational rule, architectural decision, and feature status lives in Git rather than chat transcripts:
- [`AGENTS.md`](../../AGENTS.md) — Concise (~100 line) navigation map and non-negotiable engineering rules. *(Must retain Next.js's `<!-- BEGIN/END:nextjs-agent-rules -->` block untouched so `next dev` never causes uncommitted churn.)*
- [`agent-progress.md`](../../agent-progress.md) — Living handoff log of recent completions, active branches, known debt, and last verified commands.
- [`feature_list.json`](../../feature_list.json) — Machine-readable source of truth for feature & harness verification statuses (`planned`, `in_progress`, `implemented`, `verified`, `blocked`).
- `docs/` — Modular domain specifications and ADRs (`docs/decisions/`).

## Keeping Docs Accurate
When modifying any module below, update its paired doc in the same PR:
- Schema or migration changes $\to$ [`database-architecture.md`](../architecture/database-architecture.md) & [`database-migrations.md`](../operations/database-migrations.md)
- New env variable or secret $\to$ [`.env.example`](../../.env.example) & [`environment-variables.md`](../operations/environment-variables.md)
- Webhook payload/auth changes $\to$ [`botsailor-integration.md`](../integrations/botsailor-integration.md) or [`whatsapp-webhooks.md`](../integrations/whatsapp-webhooks.md)
- Layer or architecture decisions $\to$ [`dependency-rules.md`](../architecture/dependency-rules.md) + new ADR in `docs/decisions/architecture-decisions/`
- [`scripts/engineering/docs-check.ts`](../../scripts/engineering/docs-check.ts) (`npm run docs-check`) automates verification of internal links, `AGENTS.md` size/markers, `feature_list.json` integrity, and `.env.example` parity.

## Antigravity Environment Capabilities & Prompt Stability Constraints
Inspected directly against Antigravity's customization system (`agy-customizations`):
- **Supported**: Hierarchical `AGENTS.md` / `.agents/rules/*.md` (`always_on` vs `model_decision`), on-demand `.agents/skills/<name>/SKILL.md` progressive disclosure, lazy MCP tool schema loading, and specialized subagents.
- **Unsupported Platform Internals**: Repository configs cannot control LLM API `cache_control` prefix breakpoints directly or dynamically unload Antigravity's built-in core tools mid-session.
- **Practical Alternative (Part 3 & Part 4 Design)**: Keep root `AGENTS.md` and `always_on` rules compact, static, and stable across turns; offload detailed runbooks cleanly to `docs/` and task-specific `.agents/skills/` loaded only on demand ([`agent-tooling.md`](../engineering/agent-tooling.md)); place volatile task context at the end of user prompts.
