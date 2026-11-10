# System Overview

GymFlow is a multi-tenant WhatsApp lead capture, automated qualification, membership plan recommendation, and free-trial booking SaaS built for gyms.

## High-Level Architecture

![GymFlow System Architecture](../diagrams/system-architecture.svg)

```mermaid
flowchart LR
    Prospect["Prospective Gym Member (WhatsApp)"] -->|Option A: Outbound Webhook| BotSailor["BotSailor Flow Builder"]
    Prospect -->|Option B: Cloud API Webhook| Meta["Meta Graph API (v22.0)"]
    BotSailor -->|POST /api/webhook/botsailor| Runtime["Next.js App Router (Vercel)"]
    Meta -->|POST /api/webhook/whatsapp| Runtime
    Staff["Gym Owner / Staff Browser"] <-->|SSR + Server Actions| Runtime
    Runtime <-->|Prisma 7 @prisma/adapter-pg| DB[("Neon PostgreSQL")]
    Runtime -->|HTTPS Graph API| Meta
```

## Core System Components

1. **Multi-Tenant CRM Dashboard (`src/app/`)**:
   - Protected SSR pages & Client Components for overview KPIs (`/`), client pipeline & sheet inspector (`/clients`), detailed lead timeline & conversions (`/leads/[leadId]`), free-trial management (`/trials`), plan catalog (`/plans`), versioned questionnaire builder (`/chatbot-setup`), interactive preview (`/preview`), and workspace settings (`/settings`).
   - Authentication guard via `src/proxy.ts` (session cookie presence check) backed by per-request database session validation in `src/lib/auth/`.
2. **Dual WhatsApp Ingestion Channels (`src/app/api/webhook/`)**:
   - **BotSailor Integration (`/api/webhook/botsailor`)**: Primary live intake channel for BotSailor interactive chatbots and User Input Flows (`incoming_message`, `button_click`, `customer_details`), handling data integrity, echo deduplication, and conversational trial bookings.
   - **Meta Cloud API Integration (`/api/webhook/whatsapp`)**: Direct WhatsApp Business Cloud API webhook with HMAC-SHA256 verification, inbound idempotent locking, deterministic state-machine questionnaire engine, and transactional outbox dispatching.
3. **Persistence & Multi-Tenant Cache (`prisma/`, `src/lib/`)**:
   - Single PostgreSQL database partitioned logically by `gymId` across 14 domain tables.
   - Process-local generational tenant cache (`src/lib/cache/tenant-cache.ts`) coalescing concurrent reads with 30s–60s TTLs and Next.js `revalidateTag`.

## Related Documentation
- [`application-architecture.md`](./application-architecture.md)
- [`dependency-rules.md`](./dependency-rules.md)
- [`database-architecture.md`](./database-architecture.md)
- [`../integrations/botsailor-integration.md`](../integrations/botsailor-integration.md)
- [`../integrations/whatsapp-webhooks.md`](../integrations/whatsapp-webhooks.md)
