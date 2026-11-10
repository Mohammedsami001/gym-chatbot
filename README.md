# GymFlow — WhatsApp CRM & Lead Qualification Platform

GymFlow is a multi-tenant SaaS dashboard and automated WhatsApp intake platform for gyms. It captures prospective member enquiries over WhatsApp (via BotSailor webhooks or Meta WhatsApp Cloud API), tracks revisioned questionnaire answers, calculates lead priority, recommends membership plans, and manages free-trial bookings.

## Tech Stack
- **Application**: Next.js 16.4 (App Router, Turbopack, Cache Components), React 19, TypeScript 5
- **Styling & UI**: Tailwind CSS v4, Radix UI, Lucide icons
- **Database**: Neon PostgreSQL + Prisma ORM 7 (`@prisma/adapter-pg`)
- **Integrations**: BotSailor Outbound Webhooks (`/api/webhook/botsailor`), Meta WhatsApp Cloud API v22.0 (`/api/webhook/whatsapp`)
- **Hosting**: Vercel

## Local Setup
1. **Install dependencies**:
   ```bash
   npm install
   ```
2. **Configure environment variables**:
   Copy `.env.example` to `.env` and populate your local/development values (see [`docs/operations/environment-variables.md`](./docs/operations/environment-variables.md)).
3. **Generate Prisma client & verify schema**:
   ```bash
   npx prisma generate --config=prisma7.config.ts
   npx prisma validate --config=prisma7.config.ts
   ```
4. **Apply migrations (dev/test DB only)**:
   ```bash
   npx prisma migrate deploy --config=prisma7.config.ts
   ```
5. **Provision or seed local data**:
   - Demo seed (local dev only): `npx tsx prisma/seed.ts`
   - Provision individual gym login: `npx tsx scripts/provision-gym-login.ts --slug <slug> --email <email> --password <password>`
6. **Run development server**:
   ```bash
   npm run dev
   ```

## Key Commands
- `npm run health` — Fast workspace check (architecture, DB safety, `tsc`, `eslint`, Prisma validate, offline unit tests)
- `npm run pr-check` — Full 11-gate PR readiness gate (`format:check`, `test:arch`, `code-health`, `docs-check`, `test:db-safety`, `typecheck`, `lint`, `prisma validate`, `test:unit`, `npm audit --omit=dev`, `npm run build`)
- `npm run code-health` & `npm run docs-check` — Continuous entropy, dead-code, link, and `.env.example` consistency checks
- `npm run build` — Generate Prisma client and create production build (`prisma generate && next build`)
- `npx prisma validate --config=prisma7.config.ts` — Validate schema

## Database Safety
- Automated tests must run against an isolated database (`TEST_DATABASE_URL`) or explicit local opt-in (`ALLOW_DEV_DB_TESTING=true` with synthetic phones `+91987650xxxx`).
- Never point test or seed scripts at production `DATABASE_URL`.

## Documentation & Agent Harness
Start with [`AGENTS.md`](./AGENTS.md) for the engineering navigation guide, [`agent-progress.md`](./agent-progress.md) for current project state, and [`docs/`](./docs/architecture/system-overview.md) for full architecture, security, integration, and operations documentation.
