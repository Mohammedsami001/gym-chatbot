# Error Handling & Observability Standards

## Standardized Boundary Patterns

### 1. API Webhook Route Handlers (`src/app/api/webhook/*/route.ts`)
- Validate auth/signature cleanly up front (`401` on invalid/missing credentials, `403` on unauthorized gym target).
- Enforce payload size ceilings and JSON safety (`413` payload too large, `400` malformed JSON or invalid required payload fields).
- Return structured JSON error envelopes (`{ success: false, error: "..." }`) and handle Meta delivery expectations (return `200` once authenticated & parsed when acknowledging non-blocking delivery events).
- Log safe diagnostics without customer PII or credentials (`sanitizeDiagnosticKeyName()` & `[REDACTED]` scrubbing in `botsailor/service.ts`).
- *Known Debt*: `src/app/api/webhook/botsailor/route.ts` calls `recordBotSailorFailedActivity()` in `catch` blocks without nested error handling and lacks an explicit body-size cap; address in Stage 2B/3.

### 2. Server Actions (`src/app/**/actions.ts`)
- Wrap logic inside `try/catch` after calling `await requireActionAuth()`.
- Return uniform serialized result objects (`{ success: boolean; message?: string; error?: string; ... }`) rather than throwing unhandled exceptions across RSC boundaries.
- Log unexpected server exceptions cleanly (`console.error` until unified telemetry interface lands in Stage 3) without leaking database stack traces or connection URLs to client props.

### 3. Database Transactions & Retries
- Use `prisma.$transaction(...)` for multi-table writes (`lead-mutations.ts`, `trial-mutations.ts`, `botsailor/service.ts`).
- Webhook upserts in `botsailor/service.ts` implement a `MAX_RETRIES = 3` conflict retry loop; keep transactions strictly idempotent if retried (`let` variables scoped inside transaction callback, never mutated across retries!).

### 4. Eliminating Silent Swallows (Baseline Anti-Patterns)
Stage 0 identified silent empty catches (`catch {}` or `.catch(() => {})`) in:
- `src/lib/whatsapp/crypto.ts:68-71`: Returns ciphertext verbatim on AES-GCM decrypt failure instead of distinguishing unencrypted migration tokens from genuine decryption corruption.
- `src/lib/auth/session.ts:85,100,118,127`: Silently swallows DB errors during expired-session delete and logout invalidation.
- `src/lib/auth/cookies.ts:22,35,51` & `src/lib/cache/tenant-cache.ts:171`: Swallows Next.js context errors outside HTTP requests cleanly, which should emit structured debug/telemetry diagnostics when running inside real HTTP requests.
