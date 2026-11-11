# Database Migrations & Tenant Provisioning

GymFlow manages PostgreSQL DDL strictly through Prisma ORM 7 (`prisma/migrations/`) configured by [`prisma7.config.ts`](../../prisma7.config.ts).

## Existing Migration Baseline
- `20261023181333_init` — Base enums (`GymStatus`, `Gender`)
- `20261023182023_add_application_models` — Core CRM, questionnaire, session, answer revision, plan, trial, activity, and Meta Cloud API transport tables
- `20261024123909_add_gym_account_and_session` — Dashboard authentication tables (`GymAccount`, `DashboardSession`)
- `20261111005000_enquiry_session_lifecycle` — `EnquirySession.lastCustomerActivityAt` backfill, `[status, lastCustomerActivityAt]` index, legacy multi-active archival, and partial unique active constraint (`EnquirySession_gymId_customerId_active_key`)
- `20261111214500_webhook_reliability_and_recovery` — `InboundWhatsAppMessage` lease/attempt tracking (`lockedAt`, `attemptCount`, `updatedAt`) plus durable `WebhookEvent` (with `[tenantScopeKey, provider, dedupeKey]` uniqueness and partial `PROCESSING` in-flight lock `WebhookEvent_inflight_lock_key`) and `WebhookRecoveryAttempt` audit trail tables

## Safe Migration Commands
- **Validate Schema Syntax**:
  ```bash
  npx prisma validate --config=prisma7.config.ts
  ```
- **Create Migration (Local Development DB ONLY)**:
  ```bash
  npx prisma migrate dev --config=prisma7.config.ts --name <descriptive_name>
  ```
- **Deploy Migrations (Staging / Production via `DIRECT_URL`)**:
  ```bash
  npx prisma migrate deploy --config=prisma7.config.ts
  ```

## Strict Production Database Rules
1. **Never Run Destructive Commands**: NEVER execute `prisma migrate reset`, `prisma db push --force-reset`, or unguarded cleanup scripts against production.
2. **Never Seed Demo Data in Production**: [`prisma/seed.ts`](../../prisma/seed.ts) inserts sample gyms (`apex-fitness`, `pulse-gym`, `urban-strength`) and demo accounts for local development only.
3. **Production Gym & Owner Provisioning**:
   - Ensure the target `Gym` record (`name`, `slug`, `status: 'ACTIVE'`) exists first.
   - Provision or reset owner login safely via [`scripts/provision-gym-login.ts`](../../scripts/provision-gym-login.ts):
     ```bash
     npx tsx scripts/provision-gym-login.ts --slug <gym-slug> --email <owner-email> --password <strong-password>
     ```
   - Passwords are scrypt-hashed with a random 16-byte salt; running the script again resets lockout counters (`failedLoginAttempts: 0`, `lockedUntil: null`).
