---
trigger: model_decision
description: Apply when creating, moving, or refactoring files under src/, updating imports across layers, splitting UI components, or modifying eslint.config.mjs / architecture-check.ts.
---

# GymFlow Six-Layer Architecture Rules

Enforce strict downward dependencies: `Types (1) -> Config (2) -> Repo (3) -> Service (4) -> Runtime (5) -> UI (6)`. Lower layers must never import higher layers, and zero import cycles are permitted.

- **Layer Locations**:
  - `1. Types`: [`src/types/`](../../src/types), `src/lib/*/types.ts`, [`chatbot-schema.ts`](../../src/lib/chatbot-schema.ts)
  - `2. Config`: [`src/config/`](../../src/config) (including [`env.ts`](../../src/config/env.ts), [`locale.ts`](../../src/config/locale.ts)), [`whatsapp/config.ts`](../../src/lib/whatsapp/config.ts)
  - `3. Repo`: [`src/repo/`](../../src/repo), [`prisma.ts`](../../src/lib/prisma.ts)
  - `4. Service`: [`src/service/`](../../src/service), `src/lib/botsailor/*`, `src/lib/conversation/*`, `src/lib/auth/password|session|rate-limit|ownership`, `src/lib/{gym-data,lead-mutations,plan-mutations,trial-mutations,chatbot-config}.ts`
  - `5. Runtime`: [`src/runtime/`](../../src/runtime), `src/app/api/**`, `src/app/**/actions.ts`, [`src/proxy.ts`](../../src/proxy.ts)
  - `6. UI`: `src/components/**`, `src/hooks/**`, `src/app/**` (`page.tsx`, `layout.tsx`, `*Client.tsx`, `*Table.tsx`, `*Manager.tsx`, `**/_components/**`), `src/lib/{priority,lead-status,ui-formatters}.ts`
- **Client Component Rule**: Files matching `"use client"` (including `src/app/**/_components/**`) must NEVER import `@/repo/*`, `@/service/*`, `@/runtime/*`, `@/lib/prisma`, or `@/generated/*` (enforced by [`eslint.config.mjs`](../../eslint.config.mjs)).
- **Decomposition Standard**: Place extracted route Client subcomponents in colocated `_components/` folders so Next.js excludes them from routing while [`architecture-check.ts`](../../scripts/engineering/architecture-check.ts) keeps `UI` classification cleanly.
- **Verification**: Run `npm run test:arch` after moving or adding modules. See [`docs/architecture/dependency-rules.md`](../../docs/architecture/dependency-rules.md).
