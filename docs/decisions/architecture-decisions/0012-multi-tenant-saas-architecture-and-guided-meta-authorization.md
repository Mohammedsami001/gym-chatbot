# ADR 0012: Multi-Tenant SaaS Architecture, Guided Meta Authorization & Central BotSailor Operations

- **Status**: Accepted
- **Date**: 2026-11-13
- **Author**: Antigravity (Google DeepMind Agent)
- **Supersedes/Extends**: Extends ADR 0003, ADR 0004, ADR 0006

## Context & Problem Statement

GymFlow originally operated with hardcoded single-tenant demo configurations (`fitnessclub-test-gym`, `demo-gym`), where incoming BotSailor webhooks without explicit tenant parameters defaulted to a hardcoded gym slug. To scale GymFlow as a true multi-tenant SaaS platform, gym owners must be able to self-register, configure their gyms, and independently access isolated dashboards, while staff can be invited with role-based access.

Crucially, Meta and BotSailor architecture decisions mandate:
1. **Meta Business Asset Ownership**: Every gym independently owns its Meta Business Portfolio, WABA, and WhatsApp Business phone number. GymFlow must not centrally own client Meta assets, and gym owners must never be asked for Facebook credentials or OTPs.
2. **Central BotSailor Operations**: GymFlow centrally manages one BotSailor subscription operated by platform administrators, routing individual gym WhatsApp numbers to tenant workspaces without burdening gym owners with separate BotSailor subscription fees.
3. **Guided Meta Authorization**: A structured 8-stage lifecycle coordinates partner authorization between gym owners and platform administrators.
4. **Tokenized Webhook Routing**: Each gym has a dedicated webhook token stored as a SHA-256 hash in PostgreSQL (`BotSailorIntegration`), enabling secure, constant-time database lookup without relying on single global environment secrets or silent fallbacks.

## Decision Drivers

- **Zero Silent Fallback**: Webhooks with invalid or missing tokens must fail with `401 Unauthorized` rather than falling back to demo gyms.
- **Strict Tenant Isolation**: All CRM records, leads, enquiry sessions, and customer profiles must be strictly partitioned by `gymId`. Customers sharing identical phone numbers across distinct gyms must be isolated via composite key `@@unique([gymId, phoneE164])`.
- **Three-Tier RBAC**: `SUPERADMIN` (platform console), `OWNER` (gym profile, staff invites, billing), and `STAFF` (lead operations, customer communication).
- **Harness Engineering Compliance**: Strict 6-layer architecture (`Types -> Config -> Repo -> Service -> Runtime -> UI`), files $\le 500$ lines, and zero direct Prisma access from UI/API route handlers.

## Architecture & Schema Changes

### 1. Database Model Additions & Updates (`prisma/schema.prisma`)
- **`BotSailorIntegration`**:
  * Fields: `id`, `gymId @unique`, `status` (`BotSailorIntegrationStatus`), `phoneE164`, `displayPhoneNumber`, `metaPortfolioId`, `wabaId`, `botId`, `webhookTokenHash @unique`, `webhookTokenPrefix`, `requestedAt`, `metaAuthorizedAt`, `verifiedAt`, `lastWebhookAt`, `adminNotes`.
- **`GymAccount` Multi-Seat**:
  * Dropped `@unique` on `gymId` to allow multiple accounts per gym.
  * Made `gymId String?` nullable for platform `SUPERADMIN`.
  * Added `role AccountRole @default(OWNER)` (`SUPERADMIN`, `OWNER`, `STAFF`).
  * Added `status AccountStatus @default(ACTIVE)` (`ACTIVE`, `SUSPENDED`, `INVITED`).
- **`Gym` Enhancements**:
  * Added `contactEmail`, `contactPhone`, `address`, `description`, `operatingHours`, `logoUrl`, `onboardingCompletedAt`.
  * Changed relation to `accounts GymAccount[]` (1:N).

### 2. Guided Meta Authorization Lifecycle (8 States)
```text
REQUESTED ──▶ AWAITING_META_AUTHORIZATION ──▶ META_AUTHORIZED ──▶ BOTSAILOR_SETUP ──▶ TESTING ──▶ CONNECTED
   │                                                                                         │
   ▼                                                                                         ▼
 FAILED                                                                                 DISCONNECTED
```

### 3. Database-Driven Webhook Authorization (`src/app/api/webhook/botsailor/route.ts`)
1. Extract `providedSecret` from `?token=...`, `?secret=...`, or header `X-BotSailor-Secret`.
2. Check environment secret for legacy backwards compatibility (e.g. `fitnessclub-test-gym`).
3. If not matched, compute `sha256(providedSecret)` and query `BotSailorIntegration` via `findBotSailorIntegrationByTokenHash`.
4. If found and gym status is `ACTIVE`, set `isAuthorized = true`, verify tenant scoping, and asynchronously record `lastWebhookAt`.
5. If invalid or inactive, reject immediately with `401 Unauthorized`.

### 4. Self-Service Registration & Onboarding
- `src/app/register/`: Self-service gym owner registration, slug generator, password validation ($\ge 8$ chars), duplicate email check. Automatically provisions published questionnaire v1 and 3 starter membership plans.
- `src/app/onboarding/`: Guided 3-step wizard (Gym details, Meta ownership & WhatsApp setup, Starter plans review).
- `src/app/settings/`: Modularized cards (`GymProfileCard`, `StaffManagementCard`, `BotSailorIntegrationCard`) under 500 lines.

### 5. Super Admin Platform Console (`src/app/admin/`)
- Platform-wide KPI overview (Total Gyms, Active/Inactive, WhatsApp connection statuses, Platform Leads).
- Tenant management table with search, status toggles (`ACTIVE` <-> `INACTIVE`), and BotSailor configuration modal with token regeneration.

## Consequences & Verification

- **Positive**: Complete multi-tenant scalability, privacy and credential isolation for gym owners, central operational control for BotSailor infrastructure, and zero hardcoded demo fallbacks.
- **Verification**: Fully verified by dedicated integration suite `scripts/test-multi-tenant-saas.ts`, 23 offline unit tests in `scripts/unit-tests.ts`, and all 11 gates of `npm run pr-check`.

