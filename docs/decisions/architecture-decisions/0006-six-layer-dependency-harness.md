# ADR-0006: Six-Layer One-Way Dependency Harness for GymFlow

* **Status:** Accepted *(Proposed in Stage 1; Mechanically Enforced across 0 Allowlist Exceptions in Stage 2B & Maintained in Stage 4)*
* **Date:** 2026-11-10
* **Related Implementation:** [`docs/architecture/dependency-rules.md`](../../architecture/dependency-rules.md), ESLint boundary rules ([`eslint.config.mjs`](../../../eslint.config.mjs)), [`scripts/engineering/architecture-check.ts`](../../../scripts/engineering/architecture-check.ts)

## Context & Problem
During rapid AI-assisted feature development (PRs #1–#16), `src/lib/` grew organically without automated structural guardrails. Stage 0 audit observed:
- `src/lib/botsailor/service.ts` reaching `2,984` lines with mixed transport, parsing, policy, and Prisma queries.
- UI pages (`clients/page.tsx`, `leads/[leadId]/page.tsx`) importing internal BotSailor matchers and duplicating customer profile resolution rules, while `findLeadForGym()` mixed reads with DB mutations.
- `49` pre-existing ESLint errors unblocked by missing CI workflows.

## Options Considered
1. Rely purely on markdown prompts (`AGENTS.md`) instructing agents to organize files neatly *(rejected: instructions decay across long sessions without mechanical checks)*.
2. Force a heavy microservices or clean-architecture boilerplate rewrite *(rejected: violates Part 11 rule against destabilizing Next.js conventions or over-abstracting)*.
3. Adopt the six-layer one-way dependency model (`Types -> Config -> Repo -> Service -> Runtime -> UI`) mapped naturally onto Next.js App Router, enforced via ESLint `no-restricted-imports`, circular-dependency checks, and CI structural tests.

## Decision
Adopt Option 3 incrementally across Stages 2–4:
- Establish one-way boundaries (`Types -> Config -> Repo -> Service -> Runtime -> UI`), keeping React/Next adapters (`cookies`, `revalidateTag`, `redirect`) in `Runtime`/`UI` and pure domain logic in `Service`/`Types`.
- Enforce boundaries mechanically in ESLint + `scripts/engineering/architecture-check.ts` + GitHub Actions CI.
- Migrate existing violations incrementally behind passing behavioral regression tests rather than rewriting working flows in one step.

## Consequences
* **Positive:** Invalid imports fail builds immediately in the agent loop; domain services become testable without Next.js HTTP shims; clear canonical homes eliminate duplicate parsers and giant files.
* **Tradeoffs:** Requires disciplined incremental refactoring in Stages 2B & 4; existing `src/lib/` barrel/compatibility modules must be migrated carefully so integration test imports stay clean.
