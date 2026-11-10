# Error Handling & Observability Standards

## Standardized Boundary Patterns

### 1. API Webhook Route Handlers (`src/app/api/webhook/*/route.ts`)
- Validate auth/signature cleanly up front (`401` on invalid/missing credentials, `403` on unauthorized gym target).
- Enforce explicit `512 KB` body-size ceilings and JSON safety (`413` payload too large, `400` malformed JSON or invalid required payload fields) across both Meta WhatsApp and BotSailor route handlers.
- Return structured JSON error envelopes (`{ success: false, error: "..." }`) and handle Meta delivery expectations (return `200` once authenticated & parsed when acknowledging non-blocking delivery events).
- Log safe diagnostics without customer PII or credentials (`sanitizeDiagnosticKeyName()` & `[REDACTED]` scrubbing in `src/service/botsailor/diagnostics.ts`), and wrap nested `recordBotSailorFailedActivity()` calls cleanly so fallback logging failures never crash error paths.

### 2. Server Actions (`src/app/**/actions.ts`)
- Wrap logic inside `try/catch` after calling `await requireActionAuth()` (`src/runtime/auth/guards.ts`).
- Return uniform serialized result objects (`{ success: boolean; message?: string; error?: string; ... }`) rather than throwing unhandled exceptions across RSC boundaries.
- Log unexpected server exceptions cleanly (`console.error`) without leaking database stack traces or connection URLs to client props.

### 3. Database Transactions & Retries
- Use `prisma.$transaction(...)` for multi-table writes (`lead-mutations.ts`, `trial-mutations.ts`, `src/service/botsailor/ingestion.ts`).
- Webhook upserts in `src/service/botsailor/ingestion.ts` implement a `MAX_RETRIES = 3` unique-conflict retry loop; keep transactions strictly idempotent across retries (`let` variables scoped inside transaction callback, never mutated across attempts).

### 4. Baseline Hardening Watchlist
- `src/lib/whatsapp/crypto.ts`: Returns ciphertext verbatim on legacy AES-GCM decrypt fallback so pre-encryption tokens degrade safely — migrate carefully if tightening decrypt strictness.
- `src/lib/auth/session.ts` & `src/runtime/auth/cookies.ts`: Wrap Next.js non-request cookie contexts safely without leaking session secrets.
