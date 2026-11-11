# Environment Variables Reference

All runtime, migration, and test environment variables used across GymFlow are verified against `src/` automatically via `npm run docs-check`. See [`.env.example`](../../.env.example) for template values.

| Variable | Category | Required In | Consumed By | Purpose / Safety Constraint |
| :--- | :--- | :---: | :--- | :--- |
| `DATABASE_URL` | Database | All (Prod/Dev) | `prisma.ts`, `prisma/seed.ts`, `provision-gym-login.ts` | Neon pooled PostgreSQL URL (`sslmode=require` auto-upgraded to `verify-full` unless `uselibpqcompat` set). |
| `DIRECT_URL` | Database | Migrations | `prisma7.config.ts` | Direct non-pooled Neon URL required for `prisma migrate deploy` / `validate`. |
| `NEXT_PUBLIC_APP_URL` | App / Hosting | Prod / Preview | Runtime URL generation | Canonical public HTTPS origin. Safe for public exposure; never store secrets under `NEXT_PUBLIC_*`. |
| `NODE_ENV` | Runtime | Auto (`next`/`node`) | `prisma.ts`, `cookies.ts`, `crypto.ts`, `test-db-safety.ts` | Gates `Secure` cookies, production key enforcement, dev global singletons, and locks out test runners. |
| `VERCEL_ENV` | Runtime | Auto (Vercel) | `config/env.ts`, `test-db-safety.ts` | Secondary production safety guard checked by test runners (`=== "production"` blocks execution). |
| `BOTSAILOR_WEBHOOK_SECRET` | BotSailor | Prod / Preview / Dev | `src/service/botsailor/tenant-resolver.ts` | Global shared secret validated via `timingSafeEqual`. Webhook fails closed (`401`) if absent. |
| `BOTSAILOR_WEBHOOK_SECRET_<SLUG>` | BotSailor | Optional (Per-Gym) | `src/service/botsailor/tenant-resolver.ts` | Tenant-specific secret override (slug uppercase with `_`). Authorizes writes to matching gym. |
| `DEFAULT_GYM_SLUG` | BotSailor | Optional (Dev/Single) | `src/config/env.ts`, `test-deployed-botsailor.ts` | Default target gym slug when webhook omits `?gym=`. |
| `BOTSAILOR_AUTHORIZED_GYMS` | BotSailor | Prod / Multi-Tenant | `src/config/env.ts` | Comma-separated allowlist of gym slugs/IDs permitted via global webhook secret. |
| `BOTSAILOR_GYM_SLUG` | BotSailor | Legacy / Optional | `src/config/env.ts` | Legacy alias checked before `DEFAULT_GYM_SLUG` & `BOTSAILOR_AUTHORIZED_GYMS`. |
| `WHATSAPP_APP_SECRET` | Meta Cloud API | Prod (if Meta enabled) | `whatsapp/crypto.ts` | HMAC-SHA256 signing key for `X-Hub-Signature-256` webhook validation. |
| `WHATSAPP_VERIFY_TOKEN` | Meta Cloud API | Prod (if Meta enabled) | `whatsapp/config.ts` | Challenge token matched on Meta `GET` webhook subscription. |
| `WHATSAPP_TOKEN_ENCRYPTION_KEY` | Meta Cloud API | **Required in Prod** | `whatsapp/crypto.ts` | 64-char hex AES-256-GCM key encrypting per-gym tokens at rest. Throws in prod if missing. |
| `WHATSAPP_GRAPH_API_VERSION` | Meta Cloud API | Optional (def: `v22.0`) | `whatsapp/config.ts` | Meta Graph API version path segment. |
| `WHATSAPP_API_BASE_URL` | Meta Cloud API | Optional | `whatsapp/config.ts` | Defaults to `https://graph.facebook.com`. |
| `WHATSAPP_SYSTEM_ACCESS_TOKEN` | Meta Cloud API | Optional | `whatsapp/config.ts`, `outbound.ts` | Server-level Meta token fallback when per-gym `encryptedToken` is empty. |
| `CRON_SECRET` | Background Cron | Prod (Vercel Cron) | `src/config/session.ts`, `src/runtime/auth/cron.ts` | Bearer token validated via `timingSafeEqual` on `/api/cron/abandon-sessions`. |
| `TEST_DATABASE_URL` | Testing Safety | Automated Tests | `scripts/test-db-safety.ts`, `prisma.ts` | Dedicated Neon test branch or local Postgres URL overriding `DATABASE_URL` in protected test scripts. |
| `ALLOW_DEV_DB_TESTING` | Testing Safety | Local Test Fallback | `scripts/test-db-safety.ts` | Must equal `"true"` to test locally without `TEST_DATABASE_URL` (`ALLOW_TEST_ON_DEV` is legacy alias). |
| `BOTSAILOR_WEBHOOK_URL`, `TEST_PHONE` | CLI Test Script | Script-Only (`test-deployed-botsailor.ts`) | `scripts/test-deployed-botsailor.ts` | Overrides target webhook URL (`localhost` default) / test phone for manual smoke checks. |

## Security & Drift Rules
- Never commit real `.env` files to Git (protected by `.gitignore`).
- New `process.env.*` accesses in `src/` are validated centrally through Config modules (`src/config/env.ts`, `src/lib/whatsapp/config.ts`) and enforced against `.env.example` on every PR via `npm run docs-check`.
