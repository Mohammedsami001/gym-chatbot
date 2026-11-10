# GymFlow Backend PRD — Services & WhatsApp Architecture

**Version:** 2.1 (Historical Reference PRD)  
**Date:** November 2026  
**Status:** Superseded for live implementation details by [`docs/architecture/system-overview.md`](./architecture/system-overview.md) and [`docs/integrations/`](./integrations/whatsapp-webhooks.md)  
**Target:** Engineering, Backend Development  

---

## 1. Objective & Scope

GymFlow automates prospective gym member qualification, plan recommendations, and free trial bookings directly over WhatsApp, synchronizing every prospect interaction in real time with a multi-tenant web dashboard.

This document outlines the **backend services**, the **WhatsApp Cloud API integration**, and the **system architecture** required to begin implementation immediately.

---

## 2. System Architecture

![GymFlow System Architecture](./diagrams/system-architecture.svg)

<details>
<summary>View Mermaid Source</summary>

```mermaid
flowchart TD
    subgraph WhatsApp["WhatsApp Network"]
        Prospect["Prospect\n(Customer Phone)"]
        Meta["Meta Cloud API\n(Graph API v22.0)"]
    end

    subgraph Backend["GymFlow Backend (Next.js & Node.js)"]
        Webhook["Webhook Handler\n/api/webhook/whatsapp"]
        Crypto["Crypto & Security\n(HMAC-SHA256 & AES-256)"]
        Idempotency["Idempotency Service\n(Inbound Lock)"]
        Engine["Conversation Engine\n(State Machine)"]
        Outbox["Transactional Outbox\n(Outbound Dispatcher)"]
        Cache["Tenant Cache\n(Generational Invalidation)"]
    end

    subgraph Storage["Database Tier (Neon PostgreSQL)"]
        DB[("Neon Database\n(Prisma 7 ORM)")]
    end

    subgraph DashboardUI["Gym Staff Dashboard"]
        Staff["Gym Staff / Owner\n(/clients & /trials)"]
    end

    Prospect <-->|"1. Chat Messages"| Meta
    Meta -->|"2. POST Webhook"| Webhook
    Webhook -->|"3. Verify Signature"| Crypto
    Webhook -->|"4. Deduplicate"| Idempotency
    Idempotency <-->|"5. Check/Lock"| DB
    Webhook -->|"6. Process Message"| Engine
    Engine <-->|"7. Read/Write State"| DB
    Engine -->|"8. Queue Replies"| Outbox
    Outbox -->|"9. Send HTTP POST"| Meta
    Outbox <-->|"10. Update Sent/Delivered"| DB
    Webhook -->|"11. Invalidate Cache"| Cache
    Staff <-->|"12. Real-time SSR / Actions"| DB
    Staff -.->|"13. Fast Reads"| Cache
```
</details>

---

## 3. Backend Services & Responsibilities

The backend is modularized into dedicated services across `src/lib/` and `src/app/api/`:

| Service | Location | Primary Responsibilities |
|---|---|---|
| **Webhook Handler** | `src/app/api/webhook/whatsapp/route.ts` | • Handles Meta verification handshake (`GET`)<br/>• Receives event notifications (`POST`)<br/>• Enforces 512KB payload ceiling<br/>• Routes messages to Engine and receipts to Outbox |
| **Crypto & Auth Guard** | `src/lib/whatsapp/crypto.ts` | • Verifies Meta `X-Hub-Signature-256` HMAC-SHA256<br/>• Encrypts/decrypts gym system tokens at rest using AES-256-GCM<br/>• Timing-safe signature comparison |
| **Idempotency Service** | `src/lib/conversation/idempotency.ts` | • Deduplicates webhook events via unique `[integrationId, providerMessageId]`<br/>• Locks status: `RECEIVED` → `PROCESSING` → `PROCESSED`<br/>• Prevents double-processing of identical messages |
| **Conversation Engine** | `src/lib/conversation/engine.ts` | • Master conversation state machine<br/>• Resolves/reopens Customer and Lead records<br/>• Validates question answers and manages question flow<br/>• Handles global commands (`BACK`, `STARTOVER`, `DELETE`, `PLANS`, `JOIN`, `TRIAL`) |
| **Questionnaire Flow** | `src/lib/conversation/question-flow.ts`<br/>`src/lib/conversation/answer-store.ts` | • Traverses published questionnaire version<br/>• Evaluates conditional question visibility<br/>• Validates data types (text, numbers, single/multi select)<br/>• Persists revision-tracked answers and updates customer profile |
| **Trial Booking Service** | `src/lib/conversation/trial-service.ts` | • Captures appointment dates/times from prospect chat<br/>• Creates `TrialRequest` records in `PENDING` status<br/>• Escalates lead status to `TRIAL_BOOKED` and priority to `HIGH` |
| **Transactional Outbox** | `src/lib/whatsapp/outbound.ts`<br/>`src/lib/whatsapp/adapter.ts` | • Persists outbound replies in `OutboundWhatsAppMessage`<br/>• Dispatches payloads to Meta Graph API v21.0<br/>• Enforces monotonic delivery hierarchy (`SENT` → `DELIVERED` → `READ`) |
| **Tenant Cache & Data** | `src/lib/gym-data.ts`<br/>`src/lib/cache/tenant-cache.ts` | • High-speed in-memory tenant cache with generation counters<br/>• Coalesces identical concurrent queries to protect database connections<br/>• Instant cache invalidation on inbound webhook activity |
| **Dashboard Authentication** | `src/lib/auth/`<br/>`src/app/login/actions.ts` | • HTTP-only, secure, SameSite session cookies<br/>• SHA-256 hashed database session tokens with 7-day sliding expiry<br/>• Strict tenant isolation (`assertGymOwnership`) on all server actions |

---

## 4. WhatsApp Cloud API Interaction Flow

### 4.1 End-to-End Sequence Diagram

![GymFlow WhatsApp Interaction Flow](./diagrams/whatsapp-flow.svg)

<details>
<summary>View Mermaid Source</summary>

```mermaid
sequenceDiagram
    autonumber
    actor Customer as Prospect (WhatsApp)
    participant Meta as Meta Cloud API
    participant Webhook as GymFlow Webhook
    participant Engine as Conversation Engine
    participant DB as Neon PostgreSQL
    participant Outbox as Outbox Dispatcher
    actor Staff as Gym Owner Dashboard

    Customer->>Meta: Sends "Hi" or answer
    Meta->>Webhook: POST /api/webhook/whatsapp (Payload + HMAC Signature)
    Webhook->>Webhook: Verify X-Hub-Signature-256 (HMAC-SHA256)
    Webhook->>DB: Resolve Tenant by receiving phone_number_id
    Webhook->>DB: Inbound Lock (InboundWhatsAppMessage: PROCESSING)
    
    Webhook->>Engine: processInboundMessage({gymId, phone, text})
    Engine->>DB: Find or create Customer & Lead
    Engine->>DB: Save AnswerHistory & update Lead priority
    
    opt Trial Requested
        Engine->>DB: Create TrialRequest (PENDING) & set Lead to TRIAL_BOOKED
    end

    Engine->>DB: Mark InboundWhatsAppMessage PROCESSED
    Engine-->>Webhook: Return Outbound Messages (text / buttons)

    Webhook->>Outbox: sendOutboundWhatsAppMessages()
    Outbox->>DB: Insert OutboundWhatsAppMessage (status: PENDING)
    Outbox->>Meta: POST /v22.0/{phoneId}/messages
    Meta-->>Outbox: 200 OK (wamid.XYZ)
    Outbox->>DB: Update Outbound (status: SENT, sentAt: now)
    
    Webhook->>Webhook: Invalidate gym in-memory cache
    Webhook-->>Meta: 200 OK ({ status: "ok" })
    Meta->>Customer: Deliver WhatsApp Response

    Staff->>DB: Refresh or navigate to /clients or /trials
    DB-->>Staff: View fresh lead, answers, and trial request
```
</details>

### 4.2 Outbound Delivery Status Lifecycle

![GymFlow Outbox Lifecycle](./diagrams/outbox-lifecycle.svg)

<details>
<summary>View Mermaid Source</summary>

```mermaid
stateDiagram-v2
    [*] --> PENDING: Outbox record created
    PENDING --> SENT: Graph API returns HTTP 200
    PENDING --> FAILED: Graph API returns HTTP 4xx/5xx
    SENT --> DELIVERED: Meta webhook status = "delivered"
    DELIVERED --> READ: Meta webhook status = "read"
    FAILED --> PENDING: Background retry worker
    READ --> [*]
```
</details>

*Note: The status engine enforces monotonic progression. Late or out-of-order `delivered` webhooks cannot downgrade a message already marked `READ`.*

---

## 5. Webhook Contract Specifications

### 5.1 Verification Handshake (`GET /api/webhook/whatsapp`)
* **Trigger:** Meta App setup verification.
* **Input Query:** `hub.mode=subscribe`, `hub.verify_token=<token>`, `hub.challenge=<challenge>`.
* **Behavior:** Validates `hub.verify_token === process.env.WHATSAPP_VERIFY_TOKEN`.
* **Output:** Returns `hub.challenge` string with HTTP `200 OK` (`text/plain`).

### 5.2 Event Ingestion (`POST /api/webhook/whatsapp`)
* **Header:** `X-Hub-Signature-256: sha256=<hex_hash>`.
* **Payload Size Ceiling:** 512 KB (`413 Payload Too Large` if exceeded).
* **Processing:**
  1. Resolves `phone_number_id` to active `WhatsAppIntegration`.
  2. Deduplicates event using `providerMessageId`.
  3. Parses inbound text, button reply (`button_reply.id`), or list selection (`list_reply.id`).
  4. Dispatches to `processInboundMessage()`.
  5. Queues replies in `OutboundWhatsAppMessage` and calls Meta Graph API.
  6. Acknowledges to Meta with `200 OK` within < 2 seconds.

---

## 6. Database Entities (Summary)

```mermaid
erDiagram
    Gym ||--o{ WhatsAppIntegration : "has"
    Gym ||--o{ Customer : "owns"
    Gym ||--o{ Lead : "tracks"
    Gym ||--o{ QuestionnaireVersion : "publishes"
    Gym ||--o{ EnquirySession : "hosts"
    Gym ||--o{ MembershipPlan : "offers"
    Gym ||--o{ TrialRequest : "schedules"
    Gym ||--o{ OutboundWhatsAppMessage : "sends"
    Gym ||--o| GymAccount : "authenticates"

    Customer ||--o| Lead : "links"
    Customer ||--o{ EnquirySession : "answers"
    EnquirySession ||--o{ AnswerHistory : "stores"
    Lead ||--o{ TrialRequest : "books"
```

*All records include `gymId` foreign key and composite indexes for complete multi-tenant logical partitioning.*

---

## 7. Immediate Backend Implementation Milestones

![GymFlow Implementation Roadmap](./diagrams/implementation-roadmap.svg)

<details>
<summary>View Mermaid Source</summary>

```mermaid
flowchart LR
    M1["Milestone 1\nOutbox Retry Queue"] --> M2["Milestone 2\nReal-Time Push"]
    M2 --> M3["Milestone 3\nTrial Slot Capacity"]
    M3 --> M4["Milestone 4\nMulti-Seat RBAC"]
    M4 --> M5["Milestone 5\nSession Expiry Cron"]
```
</details>

### Milestone 1: Outbox Retry Queue & Worker (Priority 1)
* **Goal:** Auto-retry transient Meta Graph API failures (HTTP 5xx, rate limits) without blocking webhooks.
* **Work:** Add `/api/cron/whatsapp-outbox/route.ts` with exponential backoff (1m, 2m, 4m, 8m).
* **Test:** Simulate Meta 503 error, verify message moves from `FAILED` to `SENT` upon recovery.

### Milestone 2: Real-Time Dashboard Push Updates (Priority 2)
* **Goal:** Automatically update `/clients` and `/trials` when leads arrive without page reload.
* **Work:** Add `/api/realtime/events/route.ts` (Server-Sent Events) tied to `invalidateGymCache()`.
* **Test:** Inbound webhook message triggers instant DOM refresh on open dashboard.

### Milestone 3: Real-Time Trial Slot Capacity (Priority 3)
* **Goal:** Prevent trial overbooking by enforcing configurable slot limits.
* **Work:** Add slot capacity validation to `trial-service.ts`.
* **Test:** Block bookings when slot limit is reached and prompt prospect for alternate time.

### Milestone 4: Multi-Seat Staff Invitation & RBAC (Priority 4)
* **Goal:** Allow gym owners to invite front-desk staff with restricted roles.
* **Work:** 1:N `GymAccount` relation, invite token generator, role middleware (`OWNER`, `STAFF`).
* **Test:** Ensure staff cannot modify billing, delete gym data, or view other gyms.

### Milestone 5: Session Inactivity Expiry Cron (Priority 5)
* **Goal:** Clean up abandoned sessions older than 24 hours.
* **Work:** Cron job moving inactive `EnquirySession` records to `ABANDONED`.
* **Test:** Verify resumption starts fresh questionnaire after 24-hour timeout.

---

## 8. Boss Sign-Off & Approvals

| Decision | Recommended Approach | Alternative | Impact |
|---|---|---|---|
| **Background Retries** | **Vercel Cron (Option A)** | Redis / QStash | Zero infrastructure cost; 1-min polling is sufficient for retry queue. |
| **Live UI Push** | **Server-Sent Events (Option A)** | Pusher / Ably WebSockets | Native Next.js HTTP streaming; zero monthly subscription cost. |
| **Trial Capacity** | **Daily Slot Counters (Option A)** | Google Calendar OAuth | Immediate setup; avoids complex 3rd-party OAuth flows. |
| **Meta WABA Setup** | **Single Tech Provider WABA** | Individual Gym Meta Apps | Standard SaaS model; gym connects via Embedded Signup. |

---

*Backend development is ready to begin with **Milestone 1 (Outbox Retry Worker)** upon approval.*
