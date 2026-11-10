---
name: gymflow-architecture-check
description: >-
  Use this skill when debugging circular imports, reverse dependency layer
  violations, ESLint Client Component import errors, or refactoring files
  across Types, Config, Repo, Service, Runtime, and UI layers.
---

# GymFlow Architecture Boundaries & Refactoring Workflow

GymFlow enforces a strict unidirectional six-layer dependency graph (`Types -> Config -> Repo -> Service -> Runtime -> UI`) mechanically via TypeScript AST checks and ESLint.

## Verification Commands

1. **Strict structural layer & cycle check**:
   `npm run test:arch`
   Executes [`architecture-check.ts`](../../../scripts/engineering/architecture-check.ts) (`--strict --quiet-allowlist`) verifying zero import cycles and zero reverse layer imports.
2. **Client boundary & lint check**:
   `npm run lint`
   Applies ESLint `no-restricted-imports` in [`eslint.config.mjs`](../../../eslint.config.mjs) across Client Components and extracted `src/app/**/_components/**` modules.
3. **TypeScript validation**:
   `npm run typecheck`

## Remediation Patterns

- **Lower layer importing UI formatting helpers**: Extract shared pure value constants/formatters to [`src/config/`](../../../src/config) (e.g., [`locale.ts`](../../../src/config/locale.ts)) and re-export from UI helpers rather than duplicating functions or importing upward.
- **Prisma types/enums needed in Client Components**: Re-export domain types/unions in [`src/types/domain.ts`](../../../src/types/domain.ts) rather than importing `@/generated/prisma/*` in `"use client"` files.
- **Large UI managers (`>500` lines)**: Split subcomponents into a colocated `_components/` folder (Next.js ignores `_`-prefixed directories for routing) while preserving props and Tailwind classes verbatim.
- **Monolithic `src/lib/` services**: Decompose cohesive domain sub-modules into `src/service/<domain>/` (`<400` lines each) with a thin compatibility barrel if legacy callers remain.
- **Reference**: [`docs/architecture/dependency-rules.md`](../../../docs/architecture/dependency-rules.md).
