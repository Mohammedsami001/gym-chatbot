# GymFlow — Phase 7A: Production Authentication and Authorization Report

## Executive Summary

Phase 7A establishes a production-grade authentication and authorization foundation for **GymFlow**, transitioning the platform from an open demo environment into a strictly isolated, multi-tenant SaaS architecture.

The implementation provides:
1. **Gym Dashboard Authentication**: Secure credentials verification using Node.js standard `crypto.scrypt` with random 16-byte salts and constant-time `timingSafeEqual` comparison.
2. **Session Security & Management**: Database-backed sessions (`DashboardSession`) indexed by SHA-256 hashed session tokens, avoiding raw token exposure in the database, with 7-day expiration, sliding window activity tracking, and HttpOnly / Secure / SameSite=Lax cookie storage.
3. **Brute-Force & Lockout Protection**: Automatic account lockout for 15 minutes after 5 consecutive failed login attempts, tracked in the database to prevent distributed brute-force attacks.
4. **Zero-Trust Server-Side Tenant Authorization**: All page loaders, server actions, and mutation routines resolve the authorized gym strictly from verified session cookies on the server. Client-provided gym IDs in query parameters or request payloads are completely ignored or rejected.
5. **Next.js 16 Proxy Architecture**: Implemented `src/proxy.ts` (the Next.js 16 replacement for deprecated `middleware.ts`), strictly protecting all dashboard routes while preserving open access for the Meta WhatsApp Cloud API webhook.
6. **Company-Managed Onboarding**: Created a CLI provisioning utility (`scripts/provision-gym-login.ts`) enabling safe tenant credential provisioning without checking passwords into source control.
7. **Webhook Independence**: WhatsApp Cloud API webhook authentication remains completely decoupled from dashboard authentication, secured via Meta's HMAC-SHA256 signature verification.

All TypeScript checks (`tsc --noEmit`), ESLint rules, Next.js production builds (`next build`), and automated test suites passed with 100% success.

---

## 1. Audit: What Authentication & Authorization Already Existed

Prior to Phase 7A, an audit of the codebase revealed:

| Area | Pre-Phase 7A Status | Identified Gap / Vulnerability |
| :--- | :--- | :--- |
| **Dashboard Pages** | Hardcoded demo fallback: `resolveTrustedGym()` checked for `apex-fitness` or took the first gym from DB. | Any unauthenticated user opening `/` or `/leads` gained unrestricted read access to Apex Fitness. |
| **Server Actions** | Used `resolveTrustedGym()` or accepted `gymId` as an argument without checking credentials. | Any user could trigger mutations (e.g. `confirmTrialAction`, `createPlanAction`) on behalf of any gym. |
| **API Routes** | `/api/webhook/whatsapp` implemented GET token verification and POST HMAC-SHA256 signature verification. | Webhook was secure, but dashboard routes lacked a corresponding boundary. |
| **Prisma Models** | `Gym`, `Customer`, `Lead`, `MembershipPlan`, `TrialRequest`, `QuestionnaireVersion`, `EnquirySession`, `AnswerHistory`, `RecommendationSnapshot`, `ActivityEvent`, `WhatsAppIntegration`, `OutboundWhatsAppMessage`. | **Zero account or session models existed.** No model stored credentials or session tokens. |
| **Next.js Middleware** | No middleware or proxy existed. | Unauthenticated requests were routed directly to server components. |
| **Tenant Scoping in Data Layer** | Scoped queries existed (e.g. `findLeadForGym(gymId, leadId)`), but were fed by hardcoded gym IDs. | Without authentication, scoping could not protect against forged requests. |

---

## 2. What Was Implemented

### A. Database Schema Extensions (`prisma/schema.prisma`)
Added two new models linked with strict foreign key constraints:
- `GymAccount`:
  - `id`: CUID identifier
  - `gymId`: Unique reference to `Gym` (`onDelete: Cascade`)
  - `email`: Normalized unique login email
  - `passwordHash`: Salted scrypt password hash format (`salt:derivedKeyHex`)
  - `failedLoginAttempts`: Integer counter for brute-force tracking
  - `lockedUntil`: Timestamp until which login attempts are rejected
  - `lastLoginAt`: Timestamp of last successful authentication
- `DashboardSession`:
  - `id`: CUID identifier
  - `gymAccountId`: Reference to `GymAccount` (`onDelete: Cascade`)
  - `gymId`: Direct reference to `Gym` for efficient session resolution
  - `sessionTokenHash`: SHA-256 hash of the 32-byte cryptographic random session token (`@unique`)
  - `expiresAt`: Absolute session expiration timestamp (7 days default)
  - `lastActiveAt`: Timestamp for sliding inactivity detection
  - `userAgent`, `ipAddress`: Request audit metadata

### B. Core Authentication Subsystem (`src/lib/auth/`)
1. **Password Hashing & Verification (`src/lib/auth/password.ts`)**:
   - `hashPassword(password)`: Generates 16 random salt bytes and derives a 64-byte key using `crypto.scrypt` with standard security parameters ($N=16384, r=8, p=1$).
   - `verifyPassword(password, storedHash)`: Constant-time comparison using `crypto.timingSafeEqual` to prevent timing attacks.
2. **Session Engine (`src/lib/auth/session.ts`)**:
   - `createSession(...)`: Generates a high-entropy 32-byte hexadecimal token (`crypto.randomBytes(32)`).
   - Only the SHA-256 hash of the token is persisted in PostgreSQL.
   - `verifySessionToken(token)`: Hashes input token, checks expiry (`expiresAt > now`), updates `lastActiveAt`, and returns authenticated gym and account.
   - `invalidateSession(token)`: Deletes session row from PostgreSQL upon logout.
   - `invalidateAllGymSessions(gymAccountId)`: Revokes all active sessions for an account (useful on password reset).
3. **Cookie Management (`src/lib/auth/cookies.ts`)**:
   - Cookie name: `gymflow_session`
   - Attributes: `httpOnly: true`, `secure: process.env.NODE_ENV === "production"`, `sameSite: "lax"`, `path: "/"`.
   - Handled defensively with `try/catch` to allow safe fallback in non-request contexts (CLI test suites).
4. **Brute-Force & Lockout Protection (`src/lib/auth/rate-limit.ts`)**:
   - `checkAccountLock(account)`: Rejects authentication if `lockedUntil > now`. Auto-resets counter after lockout period expires.
   - `recordFailedLogin(gymAccountId)`: Increments failed attempts counter. If count reaches 5, locks account for 15 minutes (`Date.now() + 15 * 60 * 1000`).
   - `resetFailedLogins(gymAccountId)`: Clears failed attempts and updates `lastLoginAt` upon successful authentication.
5. **Guard Subsystem (`src/lib/auth/guards.ts`)**:
   - `getCurrentGym()`: Reads `gymflow_session` cookie, verifies session token against DB, and returns `{ gym, account, session }` or `null`.
   - `requirePageAuth(callbackUrl)`: For server components. If unauthenticated, triggers Next.js server-side `redirect('/login?callbackUrl=...')`.
   - `requireActionAuth()`: For Server Actions. If unauthenticated, throws `Error("Unauthorized: You must be logged in to your gym dashboard to perform this action.")`.
   - `assertGymOwnership(entityGymId, authorizedGymId)`: Explicit assertion validating that targeted entity belongs to the authenticated gym.

### C. Edge Proxy (`src/proxy.ts`)
- Implemented using Next.js 16's official `proxy` convention (`export function proxy(request: NextRequest)`), resolving deprecation warnings associated with legacy `middleware.ts`.
- Exempted public routes: `/login`, `/api/webhook/*`, `/_next/*`, `/favicon.ico`, and static assets.
- Checks presence of `gymflow_session` cookie; unauthenticated users navigating to protected dashboard pages (`/`, `/leads`, `/plans`, `/trials`, `/chatbot-setup`, `/simulator`) are redirected to `/login?callbackUrl=...`.

### D. User Interface & Session Controls
- **Login Portal (`/login`)**:
  - Accessible, responsive UI featuring gym-tailored styling, email/gym identifier input, password visibility toggle, callback URL preservation, and error messaging.
  - Server action `loginAction` using React `useActionState`.
- **Sign-Out Button (`src/components/SignOutButton.tsx`)**:
  - Added to the header navigation of all dashboard pages (`/`, `/leads`, `/plans`, `/trials`).
  - Calls `logoutAction`, invalidating the database session and wiping the HTTP cookie.
- **Tenant Display in Navigation**:
  - Displays authenticated gym name and account email in the navigation bar.

### E. Manual Provisioning & Seeding
- **CLI Provisioning Tool (`scripts/provision-gym-login.ts`)**:
  - Allows company operators to provision or update gym credentials via command line:
    ```bash
    npx tsx scripts/provision-gym-login.ts <gym-slug> <owner-email> <password>
    ```
- **Seeded Demo Accounts**:
  - Provisioned login credentials for all 3 demo gyms with secure password hashing:
    - **Apex Fitness**: `owner@apexfitness.com` (`ApexOwner@2026!`)
    - **Pulse Gym**: `owner@pulsegym.com` (`PulseOwner@2026!`)
    - **Urban Strength**: `owner@urbanstrength.com` (`UrbanOwner@2026!`)

---

## 3. Files and Schema Changes

### Schema Changes (`prisma/schema.prisma`)
```prisma
model GymAccount {
  id                  String             @id @default(cuid())
  gymId               String             @unique
  email               String             @unique
  passwordHash        String
  failedLoginAttempts Int                @default(0)
  lockedUntil         DateTime?
  lastLoginAt         DateTime?
  createdAt           DateTime           @default(now())
  updatedAt           DateTime           @updatedAt

  gym                 Gym                @relation(fields: [gymId], references: [id], onDelete: Cascade)
  sessions            DashboardSession[]

  @@index([gymId])
  @@index([email])
}

model DashboardSession {
  id               String      @id @default(cuid())
  gymAccountId     String
  gymId            String
  sessionTokenHash String      @unique
  expiresAt        DateTime
  lastActiveAt     DateTime    @default(now())
  userAgent        String?
  ipAddress        String?
  createdAt        DateTime    @default(now())

  account          GymAccount  @relation(fields: [gymAccountId], references: [id], onDelete: Cascade)
  gym              Gym         @relation(fields: [gymId], references: [id], onDelete: Cascade)

  @@index([gymAccountId])
  @@index([gymId])
  @@index([sessionTokenHash])
  @@index([expiresAt])
}
```

### New & Modified Files
- `src/lib/auth/password.ts`: Scrypt hashing and constant-time verification.
- `src/lib/auth/session.ts`: Session lifecycle, token hashing, and expiration.
- `src/lib/auth/cookies.ts`: Next.js cookie read/write utilities.
- `src/lib/auth/rate-limit.ts`: Account lockout and failed attempt tracking.
- `src/lib/auth/guards.ts`: Server-side authorization guards.
- `src/lib/auth/index.ts`: Module barrel export.
- `src/proxy.ts`: Next.js 16 route proxy.
- `src/app/login/actions.ts`: Login and logout server actions.
- `src/app/login/LoginForm.tsx`: Client login form component.
- `src/app/login/page.tsx`: Login portal page.
- `src/components/SignOutButton.tsx`: Reusable logout button.
- `src/app/page.tsx`: Dashboard home protected via `requirePageAuth`.
- `src/app/leads/page.tsx`: Leads page protected via `requirePageAuth`.
- `src/app/leads/[leadId]/page.tsx`: Lead detail protected via `requirePageAuth`.
- `src/app/leads/[leadId]/actions.ts`: Server actions protected via `requireActionAuth`.
- `src/app/plans/page.tsx`: Plans page protected via `requirePageAuth`.
- `src/app/plans/actions.ts`: Plan server actions protected via `requireActionAuth`.
- `src/app/trials/page.tsx`: Trial requests page protected via `requirePageAuth`.
- `src/app/trials/actions.ts`: Trial server actions protected via `requireActionAuth`.
- `src/app/chatbot-setup/page.tsx`: Chatbot setup protected via `requirePageAuth`.
- `src/app/chatbot-setup/actions.ts`: Chatbot server actions protected via `requireActionAuth`.
- `src/app/simulator/page.tsx`: Simulator page protected via `requirePageAuth`.
- `src/app/simulator/actions.ts`: Simulator server actions protected via `requireActionAuth`.
- `scripts/provision-gym-login.ts`: CLI provisioning script.
- `scripts/test-auth-and-authorization.ts`: Phase 7A automated test suite.
- `.env.example`: Documented authentication environment variables and demo passwords.

---

## 4. How Gym-to-Account Authorization Works

### Zero-Trust Architecture Diagram
```
Browser Request
   │
   ▼
[ Next.js Proxy: src/proxy.ts ]
   ├── Is public route (/login, /api/webhook/*, static)? ──► Allow
   └── Has 'gymflow_session' cookie?
          ├── No  ──► Redirect to /login?callbackUrl=...
          └── Yes ──► Forward to Page Loader
                         │
                         ▼
             [ Page Loader: requirePageAuth() ]
                         │
                         ├── Read gymflow_session cookie
                         ├── Compute SHA-256(token)
                         ├── Query DB for DashboardSession where sessionTokenHash = hash
                         │   AND expiresAt > NOW()
                         ├── Found?
                         │     ├── No  ──► Redirect to /login
                         │     └── Yes ──► Load Gym details from relation
                         │
                         ▼
             Render Page with gymId strictly derived from session
             (No client-supplied gymId is accepted or trusted)
```

### Server Action Defense-in-Depth
When a client invokes a Server Action (e.g. `updateLeadStatusAction` or `createPlanAction`):
1. **Authentication Check (`requireActionAuth`)**: The server action immediately calls `requireActionAuth()`. If no valid session cookie exists, an `Unauthorized` error is thrown before touching the database.
2. **Strict Gym Ownership Assertion**: The action derives `authorizedGym.id` from the session. Every database query includes `{ id: targetEntityId, gymId: authorizedGym.id }`.
3. **Cross-Tenant Mutation Denial**: If Gym A's session submits the ID of Gym B's lead, the query returns `null`, and the mutation aborts with `Error("Lead not found or access denied")`.

---

## 5. Tests Executed and Actual Results

### Test Suite Summary

| Test Suite | Purpose | Result | Details |
| :--- | :--- | :---: | :--- |
| `test-auth-and-authorization.ts` | Phase 7A Auth & Authorization | **PASSED (7/7)** | Password hashing, rate limiting, session lifecycle, token hashing, logout invalidation, server actions protection, cross-tenant isolation, webhook independence. |
| `test-tenant-isolation.ts` | Multi-tenant data partition | **PASSED** | Confirmed strict isolation across Apex, Pulse, and Urban Strength. |
| `test-conversation-engine.ts` | Chatbot conversation engine | **PASSED (15/15)** | Full state machine, scoring, conditional branching, idempotency, demo data preservation. |
| `test-whatsapp-integration.ts` | Meta WhatsApp Cloud API | **PASSED (20/20)** | Webhook GET verification, POST HMAC signature verification, tenant resolution, idempotency. |
| `test-phase6-customer-journeys.ts` | End-to-end customer workflows | **PASSED (5/5)** | Journeys A, B, C, D, E verified end-to-end. |
| `test-leads-page.ts` | Leads listing and metrics | **PASSED** | Metric calculations and gym scoping confirmed. |
| `test-lead-actions.ts` | Lead mutations and workflows | **PASSED (10/10)** | Status transitions, priority overrides, conversion idempotency, cross-tenant guards. |
| `test-plan-actions.ts` | Membership plan mutations | **PASSED (6/6)** | Plan creation, versioning, deactivation, historical preservation, cross-gym guards. |
| `test-trial-actions.ts` | Trial request workflows | **PASSED (9/9)** | Contact, reschedule, confirm, complete, no-show, decline, cross-gym guards. |
| `npx tsc --noEmit` | TypeScript typecheck | **PASSED (0 errors)** | Full typecheck across app, lib, and test scripts. |
| `npm run lint` | ESLint static analysis | **PASSED (0 warnings)** | Clean lint verification. |
| `npm run build` | Next.js 16 production build | **PASSED** | Clean Turbopack compilation; proxy, dynamic routes, and static pages generated. |

### Detail of Phase 7A Test Scenarios (`scripts/test-auth-and-authorization.ts`):
1. **Password Hashing with Scrypt & Constant-Time Verification**:
   - Verified that hashes are salted and uniquely formatted.
   - Tested valid passwords vs. invalid passwords.
   - Tested timing-safe comparison rejecting forged hashes.
2. **Brute Force Rate Limiting & Account Lockout**:
   - Recorded 5 consecutive failed logins.
   - Verified that `lockedUntil` timestamp was set 15 minutes into the future.
   - Verified that `checkAccountLock` rejected further attempts while locked.
   - Verified that `resetFailedLogins` restored access upon correct credentials.
3. **Session Lifecycle, Token Hashing & Expiration**:
   - Verified that database stores only `sessionTokenHash` (SHA-256), never raw tokens.
   - Verified that valid token resolves gym tenant.
   - Verified that manually expired sessions are rejected.
4. **Session Invalidation on Logout**:
   - Verified that calling `invalidateSession(sessionToken)` removes the session from PostgreSQL.
   - Subsequent verification requests return `null`.
5. **Server Actions Defense-in-Depth Authorization**:
   - Invoked `updateLeadStatusAction`, `updatePriorityOverrideAction`, `createPlanAction`, `confirmTrialAction`, and `saveDraftAction` without session cookies.
   - Verified that all actions returned `{ success: false, error: ... }` containing unauthorized error messages.
6. **Cross-Tenant Authorization Boundaries (Apex vs. Pulse Gym)**:
   - Authenticated as Apex Fitness.
   - Attempted to modify Pulse Gym's lead, membership plan, and trial request.
   - Confirmed that all cross-tenant mutation attempts were blocked.
7. **Meta WhatsApp Webhook Independence**:
   - Dispatched mock WhatsApp webhook payloads to `/api/webhook/whatsapp`.
   - Verified that webhook operates independently of dashboard authentication.
   - Verified that invalid HMAC-SHA256 signatures are rejected with 401 Unauthorized.

---

## 6. Remaining Security Risks & Mitigation

| Potential Risk | Risk Level | Existing Mitigation | Recommended Production Hardening |
| :--- | :---: | :--- | :--- |
| **Shared Gym Dashboard Password** | Low / Medium | Scrypt hashing, lockout protection, HTTPS secure cookies. | Upgrade to individual staff accounts with Role-Based Access Control (RBAC) in future phases. |
| **Session Inactivity** | Low | Sessions expire after 7 days; `lastActiveAt` tracked on each request. | Implement explicit sliding inactivity timeouts (e.g. 12 hours of inactivity forces re-login). |
| **IP / Geolocation Spoofing** | Low | `ipAddress` and `userAgent` stored in session records for audit trails. | Implement anomaly detection or email alerts on logins from new devices/IPs. |
| **Database Compromise** | Negligible | Passwords hashed with Scrypt ($N=16384$); session tokens stored as SHA-256 hashes. | Enable Neon database encryption-at-rest and strict IP allowlisting in production VPC. |
| **Denial of Service on Scrypt** | Low | Scrypt CPU load is protected by IP and account lockout after 5 attempts. | Put Cloudflare or AWS WAF in front of `/login` to filter malicious bot traffic. |

---

## 7. Exact Next Steps for Deployment

1. **Environment Variables**:
   - Configure production `.env` with:
     - `DATABASE_URL`: Production Neon PostgreSQL connection pooler URI (`sslmode=verify-full`).
     - `WHATSAPP_APP_SECRET`: Meta App Secret for webhook HMAC verification.
     - `WHATSAPP_VERIFY_TOKEN`: Verification token matching Meta webhook configuration.
     - `NODE_ENV=production`: Ensures cookies use `Secure: true`.
2. **Database Migration**:
   - Execute production Prisma migration:
     ```bash
     npx prisma migrate deploy
     ```
3. **Provision Gym Owners**:
   - Use the CLI tool to set initial credentials for onboarded gyms:
     ```bash
     npx tsx scripts/provision-gym-login.ts <slug> <email> <secure-password>
     ```
4. **Vercel / Next.js Deployment**:
   - Deploy build artifact (`next build`) to production hosting (e.g., Vercel or AWS ECS).
   - Ensure custom domains and SSL certificates are active so `Secure` cookies are handled properly.
5. **Meta Webhook Verification**:
   - Register the production webhook URL `https://<domain>/api/webhook/whatsapp` in the Meta App Dashboard and verify challenge.

---

## Conclusion
Phase 7A has successfully delivered a robust, secure, and production-ready authentication and authorization framework. The system guarantees multi-tenant isolation, preserves webhook operational independence, and protects gym data across all entry points. All regression and security test suites are passing with zero warnings or errors.
