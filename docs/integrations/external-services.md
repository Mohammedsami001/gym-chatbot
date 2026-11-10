# External Services & Infrastructure Dependencies

GymFlow relies on four external managed platforms with no secondary queues, Redis clusters, or third-party AI LLM calls inside runtime application code.

| Service | Purpose | Integration Mechanism | Failure / Availability Considerations |
| :--- | :--- | :--- | :--- |
| **Neon PostgreSQL** | Primary multi-tenant transactional datastore | Pooled `DATABASE_URL` via `@prisma/adapter-pg` + Direct `DIRECT_URL` for Prisma 7 CLI DDL | Pooler (`-pooler`) rejects session-level migration DDL; test suites must target isolated Neon branches (`TEST_DATABASE_URL`). |
| **Vercel** | Application runtime, Next.js 16 SSR/RSC hosting, webhook endpoints | Serverless Functions (`nodejs`), automatic Turbopack builds (`npm run build`) | Process-local `tenant-cache.ts` `Map` is per-Lambda instance; configure preview & prod env vars cleanly for webhook testing. |
| **BotSailor** | WhatsApp flow builder & chatbot forwarding lead events | HTTP POST to `/api/webhook/botsailor` with secret + source query param | Single-URL outbound UI necessitates query secret auth; webhook timeouts or retries rely on idempotent upserts & echo dedup. |
| **Meta WhatsApp Cloud API** | Direct bidirectional WhatsApp Business messaging (`v22.0`) | Webhook delivery to `/api/webhook/whatsapp` + Graph API HTTP POST (`outbound.ts`) | Uses 10s request timeout (`adapter.ts`); transient `5xx`/`429` failures mark `OutboundWhatsAppMessage` as `FAILED` (async retry cron planned, not yet implemented). |
