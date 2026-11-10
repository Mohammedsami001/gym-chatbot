# ADR-0004: Database-Backed Sessions with Scrypt Hashing & Per-Account Lockout

* **Status:** Accepted *(Reconstructed from codebase on `2026-11-10`; original migration `2026-10-24`)*
* **Origin:** Reconstructed from `prisma/migrations/20261024123909_add_gym_account_and_session/`, `src/lib/auth/*`, `src/runtime/auth/*`, `src/app/login/actions.ts`
* **Related Implementation:** [`src/lib/auth/session.ts`](../../../src/lib/auth/session.ts), [`src/lib/auth/password.ts`](../../../src/lib/auth/password.ts), [`src/runtime/auth/guards.ts`](../../../src/runtime/auth/guards.ts)

## Context & Problem
Dashboard routes expose sensitive lead phone numbers, webhook settings, and membership catalogs across multiple gyms. GymFlow needed immediate server-side session revocation, zero third-party auth vendor lock-in, and zero extra dependencies beyond Node stdlib + Prisma.

## Decision
Implement custom auth using Node `node:crypto` only:
- Passwords salted & hashed with `crypto.scrypt` (`N=16384, r=8, p=1, keylen=64`), checked with `crypto.timingSafeEqual`.
- Random 256-bit session tokens generated via `crypto.randomBytes(32)`, stored in `DashboardSession` strictly as SHA-256 hashes (`expiresAt` 7 days, debounced `lastActiveAt` updates every 15 mins), delivered via `HttpOnly` `SameSite=Lax` cookie `gymflow_session`.
- Brute-force protection via `GymAccount.failedLoginAttempts` (locks 15 min after 5 failures).
- Two-tier enforcement: fast cookie-presence check in `src/proxy.ts` + full DB verification in `requirePageAuth()` / `requireActionAuth()`.

## Consequences
* **Positive:** Zero external auth dependencies or JWT revocation blind spots; `invalidateAllGymSessions(gymId)` revokes compromised access immediately.
* **Known Constraints:** MVP supports one `GymAccount` per `Gym`; lockout is per account without IP rate limiting.
