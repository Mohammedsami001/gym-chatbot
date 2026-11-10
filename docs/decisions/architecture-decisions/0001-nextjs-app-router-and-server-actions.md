# ADR-0001: Next.js App Router with Server Actions and Proxy Guard

* **Status:** Accepted *(Reconstructed from existing codebase on `2026-11-10`; original commits `2026-10-23`)*
* **Origin:** Reconstructed from `package.json`, `next.config.ts`, `src/app/`, and `src/proxy.ts`
* **Related Implementation:** [`next.config.ts`](../../../next.config.ts), [`src/proxy.ts`](../../../src/proxy.ts), `src/app/**/page.tsx`, `src/app/**/actions.ts`

## Context & Problem
GymFlow needed a full-stack React dashboard for gym staff (KPIs, leads, trial scheduling, plans, chatbot configuration) alongside webhook HTTP endpoints (`POST /api/webhook/*`), deployed serverlessly on Vercel with minimal boilerplate between database queries and UI forms.

## Options Considered *(Reconstructed)*
- Separate Express/Fastify backend + SPA frontend.
- Monolithic Next.js App Router using React Server Components (`await connection()` + `<Suspense>`) + Server Actions (`"use server"`) + Route Handlers (`api/webhook/*`).

## Decision
Use Next.js 16.4 App Router (`cacheComponents: true`, `partialPrefetching: true`, Turbopack) for both SSR UI views/mutations and public webhook API routes, guarded at edge/proxy level by `src/proxy.ts` (allowing `/api/webhook/*` unauthenticated while redirecting browser routes missing session cookies).

## Consequences
* **Positive:** Zero REST CRUD boilerplate for dashboard mutations (`actions.ts`); single deployment unit on Vercel; built-in Server Component data serialization boundary checks.
* **Tradeoffs / Debt Discovered:** Requires strict `cacheComponents` compliance (`await connection()` inside `<Suspense>`) on authenticated routes, and Server Pages (`clients/page.tsx`, `leads/[leadId]/page.tsx`) easily leaked business logic unless enforced by explicit layer boundaries (addressed in Stage 2).
