# ADR-0007: Enquiry Session Lifecycle & Dual 24-Hour Abandonment Strategy

* **Status:** Accepted
* **Date:** 2026-11-11
* **Related Implementation:** [`prisma/schema.prisma`](../../../prisma/schema.prisma), [`src/service/sessions/lifecycle.ts`](../../../src/service/sessions/lifecycle.ts), [`src/service/sessions/abandonment.ts`](../../../src/service/sessions/abandonment.ts), [`src/app/api/cron/abandon-sessions/route.ts`](../../../src/app/api/cron/abandon-sessions/route.ts), [`vercel.json`](../../../vercel.json)

## Context & Problem
Previously, GymFlow reused `ACTIVE` `EnquirySession` records indefinitely and had only a generic `@updatedAt` timestamp:
- System writes (cron transitions, cursor updates, metadata fixes) mutated `updatedAt`, making accurate 24-hour customer inactivity tracking impossible.
- No DB constraint prevented concurrent webhooks for the same customer from inserting duplicate `ACTIVE` sessions.
- Outbound bot messages, delivery/read receipts, internal retries, and unclassified `UNKNOWN` webhooks could either create sessions or blur customer inactivity state.
- Returning customers needed fresh sessions cleanly separated from abandoned journeys while preserving permanent `Customer` and `Lead` continuity and historical `AnswerHistory` / `ActivityEvent` records.

## Options Considered
1. Poll inactivity only via high-frequency cron (e.g. every 5 minutes) *(rejected: exceeds Vercel Hobby plan cron frequency limits and leaves a race window between inactivity expiration and cron tick)*.
2. Expire lazily only on inbound webhooks *(rejected: sessions of customers who never return would stay `ACTIVE` indefinitely when the dashboard is closed)*.
3. **Dual Strategy (Daily Vercel Cron + Atomic Inline Expiry Guard + Partial Unique Index):** Combine a Hobby-compatible daily cron sweep (`0 2 * * *`) with exact 24-hour inline expiry inside incoming customer webhooks, backed by an explicit `lastCustomerActivityAt` column and a PostgreSQL partial unique index `WHERE ("status" = 'ACTIVE')`.

## Decision
Adopt Option 3:
1. Track `EnquirySession.lastCustomerActivityAt`, advanced strictly by genuine customer-originated messages, button/menu interactions, and form submissions (filtering out `NON_CUSTOMER_EVENT`, `UNKNOWN`, duplicate `eventId` retries, button echoes, Meta `statuses`, dashboard visits, and staff edits).
2. Enforce `<= 1` active session per `(gymId, customerId)` at PostgreSQL level (`@@unique(..., where: { status: "ACTIVE" })` via Prisma 7 `partialIndexes`) paired with retry loops in [`runWithSessionConcurrencyRetry`](../../../src/service/sessions/lifecycle.ts).
3. Run both inline 24h checks in [`resolveActiveSessionForCustomerTx`](../../../src/service/sessions/lifecycle.ts) and scheduled sweeps in [`abandonInactiveSessions`](../../../src/service/sessions/abandonment.ts) via `/api/cron/abandon-sessions` (`Bearer CRON_SECRET`), using conditional atomic `updateMany` so concurrent cron runs and returning customer webhooks converge idempotently with zero duplicate `ENQUIRY_SESSION_ABANDONED` events.

## Consequences
* **Positive:** Works reliably on Vercel Hobby plans while still enforcing exact 24-hour timeouts immediately on returning customer interactions; historical session answers remain strictly scoped by `sessionId` and permanent `Customer`/`Lead` continuity is preserved.
* **Tradeoffs:** Multi-session customers with an empty brand-new `ACTIVE` session rely on ordered multi-session profile/goal resolution ([`profile-resolver.ts`](../../../src/service/leads/profile-resolver.ts)) for Lead summary displays rather than duplicating old `AnswerHistory` rows.

