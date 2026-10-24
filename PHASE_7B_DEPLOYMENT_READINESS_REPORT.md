# GymFlow — Phase 7B: Production Deployment Readiness Report

## Executive Summary

Phase 7B audits, validates, and prepares the **GymFlow** multi-tenant WhatsApp SaaS platform for live production deployment on **Vercel** connected to a serverless **Neon PostgreSQL** database and the **Meta WhatsApp Cloud API**.

All automated verification checks have passed:
- **Build**: `prisma generate && next build` compiled successfully via Next.js 16.4.3 Turbopack with 0 errors.
- **Typecheck**: `npx tsc --noEmit` passed with 0 errors.
- **Lint**: `npm run lint` passed with 0 warnings and 0 errors.
- **Migrations**: Database schema confirmed up to date across all 3 migrations via `npx prisma migrate status`.
- **Zero Secrets Committed**: All `.env` files are ignored by Git; `.env.example` documents variables using safe placeholders only.

---

## 1. Production Readiness Audit & Blocker Analysis

### Audit Findings

| Component | Current Implementation | Production Status | Blocker / Resolution |
| :--- | :--- | :--- | :--- |
| **Next.js Engine** | Next.js 16.4.3 (App Router + Turbopack) | **READY** | Pre-rendering and dynamic route generation confirmed functional. |
| **Prisma ORM** | Prisma 7.10.1 (`@prisma/adapter-pg`, custom output `src/generated/prisma`) | **RESOLVED** | **Identified Blocker**: `src/generated/prisma` is in `.gitignore`. A fresh clone in CI/CD would fail to find `@/generated/prisma/client`.<br>**Resolution**: Added `postinstall: "prisma generate"` and updated build script to `"prisma generate && next build"` in `package.json`. |
| **Edge Routing Proxy** | `src/proxy.ts` exporting `proxy()` | **READY** | Exempts `/api/webhook/*` from session checks so Meta's servers receive unrestricted access. Protects all dashboard pages (`/`, `/leads`, `/plans`, `/trials`, `/chatbot-setup`, `/simulator`). |
| **Database Connection** | Neon PostgreSQL with `@prisma/adapter-pg` driver adapter | **READY** | Dual-URL architecture: `DATABASE_URL` (pooled) for Next.js runtime, `DIRECT_URL` (non-pooled) for Prisma CLI migrations in `prisma7.config.ts`. |
| **Migrations** | 3 deterministic migrations in `prisma/migrations` | **READY** | `npx prisma migrate status` confirms database is up to date. Safe command `npx prisma migrate deploy` verified. |
| **Data Seeding** | `prisma/seed.ts` | **SAFE** | No automatic seed command is wired into `package.json` or `prisma7.config.ts`. Production migrations will **never** drop data or seed demo gyms. |
| **Authentication** | Scrypt password hashing, SHA-256 hashed session tokens, HttpOnly/Secure cookies | **READY** | Complete tenant isolation and server-side authorization active across all loaders and server actions. |
| **WhatsApp Webhook** | `/api/webhook/whatsapp` | **READY** | Verified GET challenge handshake and POST HMAC-SHA256 signature verification with AES-256-GCM token decryption. |

---

## 2. Environment Configuration Guide

All production environment variables must be configured in **Vercel Project Settings > Environment Variables** (applied to *Production* and *Preview* environments).

> [!CAUTION]
> Never commit real database connection strings, encryption keys, or Meta secrets to Git.

### Environment Variable Mapping Table

| Variable Name | Target Service | Origin / Source | Purpose | Required in Prod? |
| :--- | :--- | :--- | :--- | :---: |
| `DATABASE_URL` | Vercel | Neon Console > Connection Details > "Pooled connection" | Connection pooler string used by Next.js application runtime with connection pooling. | **YES** |
| `DIRECT_URL` | Vercel / CI | Neon Console > Connection Details > "Direct connection" | Non-pooled connection string used exclusively by Prisma CLI for migrations (`prisma migrate deploy`). | **YES** |
| `WHATSAPP_APP_SECRET` | Vercel | Meta Developer Portal > App Dashboard > App Settings > Basic > App Secret | Secret key used to verify `X-Hub-Signature-256` HMAC-SHA256 signatures on inbound WhatsApp webhooks. | **YES** |
| `WHATSAPP_VERIFY_TOKEN` | Vercel & Meta | Chosen by system operator | Shared verification token configured in Meta Webhook subscription settings for GET challenge verification. | **YES** |
| `WHATSAPP_TOKEN_ENCRYPTION_KEY` | Vercel | Generated 32-byte hex key | Secret key used to encrypt and decrypt gym access tokens at rest via AES-256-GCM in PostgreSQL. | **YES** |
| `WHATSAPP_GRAPH_API_VERSION` | Vercel | Meta API Documentation | Graph API version for payloads and outbound messaging (default: `v22.0`). | Optional (defaults to `v22.0`) |
| `WHATSAPP_API_BASE_URL` | Vercel | Meta API Documentation | Base URL for Graph API (default: `https://graph.facebook.com`). | Optional (defaults to Meta URL) |
| `WHATSAPP_SYSTEM_ACCESS_TOKEN` | Vercel | Meta Developer Portal > WhatsApp > API Setup | Fallback system access token for debugging before per-gym tokens are onboarded. | Optional |
| `NEXT_PUBLIC_APP_URL` | Vercel | Vercel Domain / Custom Domain | Canonical public HTTPS URL of deployed application (e.g. `https://gymflow.vercel.app`). | **YES** |
| `NODE_ENV` | Vercel | Vercel System | Set automatically to `production` by Vercel. Enables `secure: true` for HTTP cookies and forces key validation. | Automatic |
| `DEMO_APEX_PASSWORD` | Local only | Local `.env` | Seed override password for Apex Fitness demo gym. | **DO NOT SET IN PROD** |
| `DEMO_PULSE_PASSWORD` | Local only | Local `.env` | Seed override password for Pulse Gym demo gym. | **DO NOT SET IN PROD** |
| `DEMO_URBAN_PASSWORD` | Local only | Local `.env` | Seed override password for Urban Strength demo gym. | **DO NOT SET IN PROD** |

### How to Generate Production Encryption Key
Run the following command in a secure terminal to generate a fresh 32-byte hexadecimal encryption key for `WHATSAPP_TOKEN_ENCRYPTION_KEY`:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

---

## 3. Database Readiness & Migration Strategy

### Migration Status
The Prisma migration history consists of 3 sequential migrations:
1. `20261023181333_init`: Enums `GymStatus` and `Gender`.
2. `20261023182023_add_application_models`: Core models (`Gym`, `Customer`, `Lead`, `MembershipPlan`, `TrialRequest`, `QuestionnaireVersion`, `EnquirySession`, `AnswerHistory`, `RecommendationSnapshot`, `ActivityEvent`, `WhatsAppIntegration`, `InboundWhatsAppMessage`, `OutboundWhatsAppMessage`).
3. `20261024123909_add_gym_account_and_session`: Authentication models (`GymAccount`, `DashboardSession`).

### Safe Production Migration Execution
To apply migrations against a production or staging database:
```bash
npx prisma migrate deploy
```
- **Safety Guarantee**: `prisma migrate deploy` executes pending SQL migrations in transactions. It does **not** prompt to reset the database and does **not** run seed scripts.
- **Connection Configuration**: Configured via `prisma7.config.ts` to use `DIRECT_URL` (direct PostgreSQL connection), bypassing PgBouncer session limitations during migration DDL operations.

### Production Gym Provisioning Workflow
To onboard a new gym account in production without putting plaintext passwords in source code or database migrations:
```bash
npx tsx scripts/provision-gym-login.ts <gym-slug> <owner-email> <strong-password>
```
The script derives a salted Scrypt hash ($N=16384, r=8, p=1$) and upserts the `GymAccount` record safely.

---

## 4. Vercel Deployment Readiness

### Architecture & Compatibility
1. **Next.js 16 & Turbopack Compatibility**: The project uses Next.js 16.4.3. Turbopack builds compile cleanly with zero warnings.
2. **Build Configuration**:
   - Framework: `Next.js`
   - Build Command: `prisma generate && next build`
   - Install Command: `npm install` (triggers `postinstall: "prisma generate"`)
   - Output Directory: `.next`
3. **Serverless Region Selection**:
   - The Neon PostgreSQL database is hosted in AWS Singapore (`ap-southeast-1`).
   - **Recommendation**: Set Vercel Function Region to `sin1` (Singapore) in **Project Settings > Functions > Function Region**. This reduces database round-trip latency from ~200ms (default US region) to ~2–5ms.
4. **Public Webhook Routing**:
   - `src/proxy.ts` guarantees that `/api/webhook/whatsapp` bypasses session cookie checks.
   - Meta's servers can deliver GET verification handshakes and POST event notifications over HTTPS without encountering authentication redirects.

---

## 5. Production Security Verification

1. **Authentication & Session Protection**:
   - Password hashes use Scrypt with 16 random salt bytes and 64-byte derived keys.
   - Verification uses constant-time `crypto.timingSafeEqual` to eliminate timing side-channels.
   - Session tokens stored in PostgreSQL are hashed using SHA-256; raw tokens are never persisted in the database.
   - Session cookies (`gymflow_session`) are configured with `HttpOnly`, `SameSite=Lax`, and `Secure` (in production).
   - Accounts are automatically locked for 15 minutes after 5 consecutive failed login attempts.
2. **Zero-Trust Server-Side Authorization**:
   - Page loaders enforce `requirePageAuth()`; server actions enforce `requireActionAuth()`.
   - Every mutation and query derives the tenant `gymId` strictly from the authenticated database session. Client-provided gym IDs in request bodies or query parameters are ignored.
3. **Webhook Security**:
   - GET handshakes require exact matching of `WHATSAPP_VERIFY_TOKEN`.
   - POST notifications enforce a 512KB payload ceiling and require valid `X-Hub-Signature-256` HMAC-SHA256 signatures matching `WHATSAPP_APP_SECRET`.
   - Outbound integration access tokens are encrypted at rest with AES-256-GCM.
4. **Information Leakage Prevention**:
   - Error messages returned from API routes and server actions return generic messages without stack traces, database details, or credentials.
   - Sensitive fields (tokens, passwords, customer phone numbers) are never logged to `stdout`/`stderr`.

---

## 6. Rollback Considerations

1. **Instant Vercel Rollback**:
   - If an issue occurs post-deployment, Vercel allows instant rollback to the previous deployment via the Vercel Dashboard (**Deployments > Instant Rollback**).
   - Because Phase 7A only added non-breaking additive tables (`GymAccount`, `DashboardSession`), rolling back the Next.js deployment to a previous build will not break database integrity.
2. **Database Rollback Strategy**:
   - The schema changes are purely additive. Previous application code that does not query `GymAccount` or `DashboardSession` continues to operate without schema conflict.
   - Neon provides Point-in-Time Recovery (PITR) branches if an emergency state recovery is required.

---

## 7. Verification: Executed vs. Pending Checks

### Checks Executed (Verified Locally & in Test Suites)
- [x] TypeScript compilation: `npx tsc --noEmit` (0 errors)
- [x] ESLint static analysis: `npm run lint` (0 warnings, 0 errors)
- [x] Next.js production build: `npm run build` (`prisma generate && next build`) (12/12 static/dynamic routes compiled)
- [x] Prisma migration status: `npx prisma migrate status` (schema is up to date)
- [x] Phase 7A Auth & Authorization tests: `test-auth-and-authorization.ts` (7/7 passed)
- [x] WhatsApp Cloud API integration tests: `test-whatsapp-integration.ts` (20/20 passed)
- [x] Conversation engine state machine tests: `test-conversation-engine.ts` (15/15 passed)
- [x] End-to-end customer journey tests: `test-phase6-customer-journeys.ts` (5/5 passed)
- [x] Multi-tenant isolation tests: `test-tenant-isolation.ts` (passed)
- [x] Secret sanitization: verified no `.env` files committed, no `NEXT_PUBLIC_` secret leaks

### Checks Pending (Require Live Deployment & Operator Execution)
- [ ] Connect Git repository to Vercel project.
- [ ] Set production environment variables in Vercel project settings.
- [ ] Execute `npx prisma migrate deploy` against the live production Neon database.
- [ ] Provision initial gym owner logins using `scripts/provision-gym-login.ts`.
- [ ] Trigger production Vercel deployment.
- [ ] Configure and verify webhook URL in Meta Developer Portal (`https://<domain>/api/webhook/whatsapp`).
- [ ] Send live test WhatsApp message from a real device to the onboarded WhatsApp Business number.

---

## 8. Step-by-Step Production Deployment Checklist

Follow these exact steps to deploy GymFlow to production:

### Step 1: Push Code to Git Repository
1. Commit all prepared deployment changes:
   ```bash
   git add .
   git commit -m "chore: prepare GymFlow for production deployment (Phase 7B)"
   git push origin main
   ```

### Step 2: Configure Neon PostgreSQL
1. Log in to [Neon Console](https://console.neon.tech).
2. Note your database connection strings:
   - **Pooled connection string** (for `DATABASE_URL`)
   - **Direct connection string** (for `DIRECT_URL`)
3. Run the database migration from your deployment terminal:
   ```bash
   npx prisma migrate deploy
   ```

### Step 3: Provision Production Gym Login
1. Provision the primary gym owner account:
   ```bash
   npx tsx scripts/provision-gym-login.ts <gym-slug> <owner-email> <strong-password>
   ```

### Step 4: Create and Configure Vercel Project
1. Log in to [Vercel](https://vercel.com) and click **Add New Project**.
2. Import the Git repository.
3. In **Project Settings**:
   - **Framework Preset**: Next.js
   - **Root Directory**: `./`
   - **Build Command**: `prisma generate && next build`
   - **Output Directory**: `.next`
   - **Functions Region**: Select `Singapore (sin1)` to match Neon AWS region.
4. In **Environment Variables**, add:
   - `DATABASE_URL`: `postgresql://[user]:[password]@[host]-pooler.[region].aws.neon.tech/neondb?sslmode=require&channel_binding=require`
   - `DIRECT_URL`: `postgresql://[user]:[password]@[host].[region].aws.neon.tech/neondb?sslmode=require&channel_binding=require`
   - `WHATSAPP_APP_SECRET`: Your Meta App Secret
   - `WHATSAPP_VERIFY_TOKEN`: Your custom webhook verification token
   - `WHATSAPP_TOKEN_ENCRYPTION_KEY`: Your generated 64-character hex key
   - `NEXT_PUBLIC_APP_URL`: `https://<your-vercel-domain>.vercel.app` (or custom domain)
5. Click **Deploy**.

### Step 5: Post-Deployment Smoke Test
1. Visit `https://<your-domain>/login`.
2. Confirm that unauthenticated access to `/` redirects to `/login`.
3. Log in with the provisioned gym owner credentials.
4. Verify dashboard analytics, leads table, membership plans, and chatbot setup views.
5. Click **Sign Out** and verify the session is destroyed.

### Step 6: Configure Meta WhatsApp Webhook
1. Log in to [Meta for Developers](https://developers.facebook.com).
2. Open your App > **WhatsApp** > **Configuration**.
3. Under **Webhook**, click **Edit**:
   - **Callback URL**: `https://<your-domain>/api/webhook/whatsapp`
   - **Verify Token**: Must match `WHATSAPP_VERIFY_TOKEN`.
4. Click **Verify and Save**. Meta will perform a GET verification handshake.
5. Click **Manage Webhook Fields** and subscribe to:
   - `messages`
   - `message_deliveries` (optional, for read/delivered receipts)
6. Send a live test message from your personal WhatsApp to the gym's WhatsApp Business number and verify conversation progression on the live dashboard.
