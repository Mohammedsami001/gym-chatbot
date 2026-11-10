# Deployment Guide (Vercel)

GymFlow deploys continuously to **Vercel** using Next.js 16 (`build` script: `prisma generate && next build`).

## Pre-Deployment Checklist
1. Verify all PR CI checks (or manual equivalents pre-Stage 3):
   - `npx tsc --noEmit` passes (`0` errors)
   - `npx prisma validate --config=prisma7.config.ts` passes
   - `npm run build` compiles and generates Next.js production artifacts cleanly
   - `npm audit --omit=dev` shows `0` vulnerabilities
2. Confirm any pending Prisma migrations are applied safely to target Neon database (`prisma migrate deploy` using `DIRECT_URL` — see [`database-migrations.md`](./database-migrations.md)).
3. Verify Vercel environment variables for **Production** (and **Preview** if testing PR webhook previews):
   - `DATABASE_URL` (pooled Neon string) & `DIRECT_URL` (direct Neon string)
   - `NEXT_PUBLIC_APP_URL`
   - `BOTSAILOR_WEBHOOK_SECRET`, `BOTSAILOR_AUTHORIZED_GYMS`, `DEFAULT_GYM_SLUG`
   - `WHATSAPP_TOKEN_ENCRYPTION_KEY`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN` (if Meta Cloud API channel is enabled)

## Vercel & Next.js Specifics
- **Webhook Routes Excluded from Auth Redirects**: `src/proxy.ts` immediately forwards `/api/webhook/*` without requiring a `gymflow_session` cookie.
- **Dynamic Server Components**: Every authenticated dashboard page calls `await connection()` inside `<Suspense>`, preventing Next.js 16 `cacheComponents` prerender errors during build.
- **Postinstall Client Generation**: `"postinstall": "prisma generate"` in `package.json` ensures `@prisma/client` types and binaries exist cleanly inside `src/generated/prisma` on fresh Vercel build containers.
- **Redirects (`next.config.ts`)**: `/leads` redirects to `/clients`; `/simulator` redirects to `/preview`.
