# GymFlow Antigravity Tooling, Context Management & Capabilities Audit

This guide inventories the actual tools available in GymFlow's Antigravity coding environment, establishes safe usage patterns, and documents which prompt-caching and tool-loading features are supported natively versus approximated by workspace structure.

---

## 1. Honest Antigravity Capabilities Audit

| Principle (Harness Engineering) | Antigravity Support Status | GymFlow Implementation |
| --- | --- | --- |
| **Persistent repo entry point** | **Supported** | Root [`AGENTS.md`](../../AGENTS.md) stays `<= 105` lines (navigation guide only) and preserves Next.js `16.4` auto-generated markers. |
| **Static vs dynamic instruction split** | **Partially supported** | Permanent rules live in [`AGENTS.md`](../../AGENTS.md) and always-on workspace rule [`01-core-safety.md`](../../.agents/rules/01-core-safety.md); session state lives separately in [`agent-progress.md`](../../agent-progress.md) and [`feature_list.json`](../../feature_list.json). |
| **Explicit API prefix-cache (`cache_control`) breakpoints** | **Unsupported natively** | Antigravity does not expose raw Anthropic/Gemini `cache_control` API headers or manual KV prefix pins to workspace configs. Closest practical alternative: keep permanent instructions small, static, and unchanged while appending task prompts dynamically. |
| **On-demand / progressive rule loading** | **Supported** | Domain and layer rules use `.agents/rules/*.md` with `trigger: model_decision` so only relevant rules expand into active context. |
| **Progressive skill discovery** | **Supported** | Task workflows live under `.agents/skills/*/SKILL.md`; Antigravity injects only `name` and `description` at session start and loads `SKILL.md` on demand. |
| **Deferred MCP tool schema loading** | **Supported (MCP)** | Optional `notion-mcp-server` tools are registered as lazy JSON schemas under `<appDataDir>/mcp/notion-mcp-server/` and invoked via `call_mcp_tool` only when required. Built-in core tools cannot be dynamically unloaded. |
| **Composed verification workflows** | **Supported** | Repository CLI workflows (`npm run health`, `npm run pr-check`, `npm run code-health`, `npm run docs-check`) aggregate multi-step output and save verbose logs to `.harness-logs/`. |

---

## 2. Environment Tool Inventory & Usage Guide

### 2.1 File Operations

| Tool | Purpose & When to Use | Inputs / Outputs | Safety & Mutability |
| --- | --- | --- | --- |
| `read_file` | Read code/docs in focused slices (`StartLine`/`EndLine` `<= 150` lines). Search with `git grep -n` first before reading large files. | `Path` (absolute), `StartLine`, `EndLine`, optional `ByteOffset` -> numbered lines. | **Read-only**. Never read/print `.env` or secret credentials. |
| `write_file` | Create new files or replace small generated artifacts/modules cleanly (`Overwrite: true` only when replacing deliberately). | `Path`, `Content`, `Overwrite`/`Append`, optional `ArtifactMetadata` (artifacts only). | **Mutates workspace files**. Never pass `ArtifactMetadata` for repo code files. |
| `edit_file` | Surgical single-block replacement (`Target` exact match -> `Replacement`) in existing source/doc files. | `Path`, exact `Target`, `Replacement`. | **Mutates workspace files**. Do not run parallel shell formatters against the same file mid-edit. |

### 2.2 Code Search

| Tool / Mechanism | Purpose & When to Use | Inputs / Outputs | Safety & Mutability |
| --- | --- | --- | --- |
| `run_command` (`git grep -n`) | Fast repository-wide symbol, route, and callsite search. Respects `.gitignore` (`src/generated/`, `.next/`, `node_modules/` skipped automatically). | Git grep flags & paths via PowerShell `CommandLine`. | **Read-only** when using `git grep` / `git log` / `git status`. Note: `rg` (ripgrep) is **not installed** on this Windows host. |

### 2.3 Git & GitHub Workflows

| Tool / Mechanism | Purpose & When to Use | Inputs / Outputs | Safety & Mutability |
| --- | --- | --- | --- |
| `run_command` (`git ...`) | Branch off latest `main`, check diffs (`git status`, `git diff`), create atomic commits, push branches cleanly. | Git CLI arguments -> stdout/stderr & exit code. | **Mutates local/remote Git state**. Never force-push shared `main`; note `gh` CLI is **not installed** on this host. |

### 2.4 Terminal & Command Execution / Background Tasks

| Tool | Purpose & When to Use | Inputs / Outputs | Safety & Mutability |
| --- | --- | --- | --- |
| `run_command` | Execute PowerShell (`Windows`) verification scripts (`npm run pr-check`, `npx tsx ...`, `npm run build`). Set `WaitMsBeforeAsync` up to `10000` ms for fast checks; longer commands auto-background and wake the agent upon completion. | `CommandLine`, `WaitMsBeforeAsync`, `IsDaemon`, `toolSummary`. | **Mutates workspace / DB if write command**. Keep `IsDaemon: false` for finite scripts; never poll with shell `sleep`. Remember PowerShell drops bare `--` before flags on `npm run ... -- --flag` — invoke `npx tsx <script> --flag` directly instead. |
| `manage_task` | Inspect (`list`, `status`), interact with (`send_input`), or stop (`kill`) running background tasks started by `run_command` or `schedule`. | `Action`, optional `TaskId`, `Input`. | **`list`/`status` read-only; `kill`/`send_input` mutating**. |

### 2.5 Testing & Harness Quality Composition

| Command / Workflow | Purpose & When to Use | Inputs / Outputs | Safety & Mutability |
| --- | --- | --- | --- |
| `npm run health` | Fast local verification loop (architecture, DB safety, `tsc`, `eslint`, Prisma validate, offline unit tests). | Runs [`scripts/engineering/health-check.ts`](../../scripts/engineering/health-check.ts) -> summary table + `.harness-logs/`. | **Read-only** verification. |
| `npm run pr-check` | Complete pre-PR gate (all 11 static, entropy, docs, DB-safety, unit, `npm audit --omit=dev`, and Next.js build checks). | Runs [`scripts/engineering/pr-readiness.ts`](../../scripts/engineering/pr-readiness.ts). | **Read-only** (+ refreshes `src/generated/prisma` build artifact). |
| `npm run code-health` | Continuous entropy check for oversized modules (`> 500` warn, `> 800` error), duplicate domain parsers/formatters, dead `src/` files, and unused `package.json` dependencies. | Runs [`scripts/engineering/code-health.ts`](../../scripts/engineering/code-health.ts). | **Read-only**. |
| `npm run docs-check` | Validates `AGENTS.md` size/markers, relative markdown links, `feature_list.json` integrity, and `.env.example` coverage. | Runs [`scripts/engineering/docs-check.ts`](../../scripts/engineering/docs-check.ts). | **Read-only**. |
| `npx tsx scripts/engineering/test-summary.ts --integration` | Runs offline unit suite plus isolated DB integration scripts matched cleanly with `--match=<pattern>`. | CLI flags -> pass/fail summary + `.harness-logs/` output. | **Mutates isolated test DB records ONLY** inside synthetic `+91987650xxxx` phone namespaces. |

### 2.6 Database Operations

| Command / Helper | Purpose & When to Use | Inputs / Outputs | Safety & Mutability |
| --- | --- | --- | --- |
| `npx prisma validate --config=prisma7.config.ts` | Validate [`schema.prisma`](../../prisma/schema.prisma) syntax and relations offline. | Schema file + `prisma7.config.ts` (note Prisma 7 requires `--config=prisma7.config.ts`). | **Read-only**. |
| `npx tsx scripts/test-*.ts` | Feature/regression integration verification against isolated DB. | Requires `TEST_DATABASE_URL` or `ALLOW_DEV_DB_TESTING=true` enforced by `ensureSafeTestDatabase()`. Audited statically by `npm run test:db-safety`. | **Mutates test database only**. Never run `prisma migrate reset` or `prisma/seed.ts` against production. |
| `npx tsx scripts/backfill-activity-sync.ts` | Idempotent operator backfill from historical WhatsApp activity timelines (replaces legacy GET read-path side effects). | Optional `--apply` (defaults to `--dry-run`). | **`--dry-run` read-only; `--apply` mutates lead/trial state**. |

### 2.7 Browser, Web Research & External MCP Services

| Tool | Purpose & When to Use | Inputs / Outputs | Safety & Mutability |
| --- | --- | --- | --- |
| `search_web` | Research external documentation, framework APIs, or CVE advisories when local docs/code are insufficient. | `query`, optional `domain`. | **Read-only (external network)**. Never bypass CAPTCHA or security boundaries. |
| `list_plugin_accounts` / `search_marketplace` | Discover installed plugins or Marketplace extensions only when an external workflow requires one. | Keyword queries -> catalog matches & account status. | **Read-only**. |
| `call_mcp_tool` / `list_resources` / `read_resource` | Call lazy-loaded MCP servers (currently `notion-mcp-server`, `24` lazy JSON tools) ONLY after reading the tool's JSON schema file under `<appDataDir>/mcp/notion-mcp-server/`. | `ServerName`, `ToolName`, `Arguments`. | **Depends on MCP endpoint** (read vs write Notion pages/blocks). |

### 2.8 Deployment & Production Monitoring

| Mechanism | Purpose & When to Use | Inputs / Outputs | Safety & Mutability |
| --- | --- | --- | --- |
| GitHub Actions CI ([`ci.yml`](../../.github/workflows/ci.yml) & [`maintenance.yml`](../../.github/workflows/maintenance.yml)) | Automatic PR quality gate & weekly entropy/audit check on GitHub. | Triggered by PR/push/schedule -> step checkmarks. | **Read-only** (placeholder CI env vars). |
| Local/Preview Smoke Script (`scripts/test-deployed-botsailor.ts`) | Verify webhook HTTP contract against local dev server (`http://localhost:3000` default). | `--allow-remote-target` opt-in required for remote URLs; `ensureSafeTestDatabase()` runs before cleanup. | **Mutates target webhook DB state**. |
| Vercel CLI (`npx vercel ...` via `run_command`) | Inspect deployment build logs or trigger preview deployments only when explicitly requested by user. | Vercel CLI subcommands. | **Can inspect logs (read-only) or modify deployments (mutating)**. |

### 2.9 Agent Coordination & User Clarification

| Tool | Purpose & When to Use | Inputs / Outputs | Safety & Mutability |
| --- | --- | --- | --- |
| `invoke_subagent` / `define_subagent` / `manage_subagents` / `send_message` | Delegate isolated read-only codebase surveys (`research`) or independent parallel tasks (`self`). Avoid spawning subagents for trivial single-file edits. | `TypeName`, `Role`, `Prompt`, `Workspace`. | **Read-only for `research`; `Workspace: inherit` shares repo files for `self`**. |
| `ask_question` | Resolve ambiguous product requirements with concise multiple-choice prompts. | `questions[]` with recommended options. | **Read-only**. |
| `schedule` | Schedule one-shot non-blocking wakeups or recurring cron checks (never use shell `sleep`). | `DurationSeconds` or `CronExpression`, `Prompt`. | **Registers background schedule**. |

---

## 3. Related Documentation

- Agent entry point: [`AGENTS.md`](../../AGENTS.md)
- Layer enforcement: [`docs/architecture/dependency-rules.md`](../architecture/dependency-rules.md)
- Testing & DB safety: [`docs/engineering/testing-strategy.md`](./testing-strategy.md)
- Continuous code health & doc checks: [`docs/maintenance/code-health.md`](../maintenance/code-health.md), [`docs/maintenance/documentation-maintenance.md`](../maintenance/documentation-maintenance.md)
