# Security Guidelines

## Multi-Tenant Isolation (Top Priority)
- **Strict Session Derivation**: Dashboard SSR pages (`requirePageAuth()`) and Server Actions (`requireActionAuth()`) derive `gym.id` exclusively from the validated HTTP-only cookie session in PostgreSQL. Never accept `gymId` as a trusted argument from client forms or search params.
- **Defense-in-Depth Ownership**: Use `assertGymOwnership(record, auth.gym.id, entityName)` (`src/lib/auth/guards.ts`) alongside explicit `where: { id, gymId }` filters in every query and mutation.
- **Webhook Tenant Routing**: Meta webhooks resolve tenants solely via `WhatsAppIntegration.phoneNumberId` where `isActive: true` and `gym.status === "ACTIVE"`. BotSailor webhooks must validate shared/per-tenant secret AND authorized gym slugs.
  - *Known Security Debt (`Stage 2B` Fix Required)*: `resolveGym()` (`src/lib/botsailor/service.ts:1845-1904`) hardcodes fallback gym slugs and falls back to `prisma.gym.findFirst({ orderBy: { createdAt: "asc" } })` if unconfigured. Configure explicit `DEFAULT_GYM_SLUG` / `BOTSAILOR_AUTHORIZED_GYMS` and eliminate arbitrary first-gym fallback in Stage 2B.

## Authentication & Password Storage
- Passwords hashed with Node `crypto.scrypt` (`N=16384, r=8, p=1, keylen=64`) and random 16-byte salt (`src/lib/auth/password.ts`), verified via `crypto.timingSafeEqual`.
- Account brute-force protection (`src/lib/auth/rate-limit.ts`) locks `GymAccount` for `15` minutes after `5` failed login attempts.
- Session tokens use `32` bytes (`256` bits) of cryptographic entropy stored as SHA-256 hashes in `DashboardSession`, transmitted via `HttpOnly`, `SameSite=Lax`, `Secure` (in prod) cookies (`src/lib/auth/cookies.ts`).

## Webhook Cryptography & Token Encryption
- **Meta Cloud API**: Exact raw body string verified against `X-Hub-Signature-256` (`hmac-sha256`) using `crypto.timingSafeEqual` (`src/lib/whatsapp/crypto.ts`). Payload size capped at `512 KB`.
- **BotSailor Shared Secrets**: Verified via `crypto.timingSafeEqual` across header (`X-BotSailor-Secret`, `Authorization: Bearer`) or query param (`?secret=`). Query strings exist solely because BotSailor's outbound UI only provides a URL input; secrets are immediately stripped/redacted (`[REDACTED]`) before activity logging.
- **At-Rest Integration Tokens**: Gym Meta access tokens encrypted using AES-256-GCM (`WHATSAPP_TOKEN_ENCRYPTION_KEY`); production throws if key is absent.

## Privacy & Logging Hygiene
- Never log raw `custom_fields`, customer answers, full payloads, passwords, tokens, or `DATABASE_URL` strings to console or `ActivityEvent` diagnostic failures.
- Client deletion (`deleteLeadAndCustomerInDb()` in `src/lib/lead-mutations.ts`) atomically purges customer, lead, sessions, answers, trials, WhatsApp messages, and BotSailor events containing the customer's phone, recording only a de-identified `CLIENT_DELETED` audit event.
