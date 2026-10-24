# GymFlow — Phase 5: Meta WhatsApp Cloud API Integration Report

**Project:** GymFlow — Multi-tenant WhatsApp Chatbot SaaS for Gyms  
**Phase:** Phase 5 — Meta WhatsApp Cloud API Integration  
**Date:** October 2026  
**Status:** Completed & Verified  

---

## Executive Summary

Phase 5 connects GymFlow's Phase 4 transport-independent chatbot conversation engine directly to Meta's official WhatsApp Cloud API. The integration introduces a server-side Graph API adapter, cryptographically secure webhook verification and event ingestion, tenant resolution scoped to receiving WhatsApp Business Phone Number IDs, transactional outbox messaging, and AES-256-GCM encryption for stored access tokens.

All 20 integration test scenarios, all 15 Phase 4 conversation engine tests, all tenant isolation tests, lead/plan/trial action test suites, TypeScript typechecking, ESLint, and Next.js 16 production build passed with 100% compliance.

---

## Table of Contents

1. [Architecture Overview](#1-architecture-overview)
2. [Files Created & Modified](#2-files-created--modified)
3. [Webhook Endpoints & Security](#3-webhook-endpoints--security)
   - [GET Webhook Verification Handshake](#get-webhook-verification-handshake)
   - [POST Event Ingestion & Signature Verification](#post-event-ingestion--signature-verification)
4. [Multi-Tenant Resolution Strategy](#4-multi-tenant-resolution-strategy)
5. [Inbound Payload Processing & Normalization](#5-inbound-payload-processing--normalization)
6. [Outbound Messaging & Transactional Outbox](#6-outbound-messaging--transactional-outbox)
7. [Delivery & Status Receipt Processing](#7-delivery--status-receipt-processing)
8. [Credential Storage & Encryption at Rest](#8-credential-storage--encryption-at-rest)
9. [Environment Configuration](#9-environment-configuration)
10. [Automated Verification & Test Results](#10-automated-verification--test-results)
11. [Meta Developer Dashboard Setup Guide](#11-meta-developer-dashboard-setup-guide)
12. [Known Limitations & Production Considerations](#12-known-limitations--production-considerations)

---

## 1. Architecture Overview

```mermaid
flowchart TD
    Meta[Meta WhatsApp Cloud Platform] -->|GET /api/webhook/whatsapp| WebhookGet[Verification Handshake]
    Meta -->|POST /api/webhook/whatsapp| WebhookPost[Webhook Handler]
    
    subgraph WebhookPost [Inbound Webhook Security & Ingestion]
        SigCheck{Verify X-Hub-Signature-256}
        PayloadCheck{Payload <= 512KB & Valid JSON}
        SplitEvents{Event Type}
        SigCheck -->|Invalid| Reject401[401 Unauthorized]
        SigCheck -->|Valid| PayloadCheck
        PayloadCheck -->|Invalid| Reject400[400 Bad Request]
        PayloadCheck -->|Valid| SplitEvents
    end

    SplitEvents -->|statuses| StatusHandler[Update Outbound Message Status]
    SplitEvents -->|messages| TenantResolver[Resolve Gym by Phone Number ID]
    
    TenantResolver -->|Unknown or Inactive| Ack200[200 OK - Ignored Safely]
    TenantResolver -->|Active Integration| Dedupe[Idempotency Check]
    
    Dedupe -->|Duplicate| CacheReply[Replay Cached Outbound Message]
    Dedupe -->|New Message| Engine[Phase 4 Conversation Engine]
    
    Engine --> Outbox[Transactional Outbox Service]
    Outbox --> Decrypt[Decrypt Gym Token AES-256-GCM]
    Decrypt --> GraphAPI[Meta Graph API Client]
    GraphAPI -->|POST /v22.0/PHONE_NUMBER_ID/messages| Meta
```

---

## 2. Files Created & Modified

### New Modules (`src/lib/whatsapp/`)

| File | Purpose |
|---|---|
| [`src/lib/whatsapp/types.ts`](file:///d:/gym-whatsapp-agent/src/lib/whatsapp/types.ts) | TypeScript interfaces for Meta webhooks, text/interactive messages, statuses, outbound payloads, and Graph API responses. |
| [`src/lib/whatsapp/config.ts`](file:///d:/gym-whatsapp-agent/src/lib/whatsapp/config.ts) | Centralized configuration for Graph API versions (`v22.0`), base URLs, verify tokens, app secrets, and encryption keys. |
| [`src/lib/whatsapp/crypto.ts`](file:///d:/gym-whatsapp-agent/src/lib/whatsapp/crypto.ts) | Constant-time HMAC-SHA256 signature verification and AES-256-GCM encryption/decryption for credentials at rest. |
| [`src/lib/whatsapp/payloads.ts`](file:///d:/gym-whatsapp-agent/src/lib/whatsapp/payloads.ts) | Inbound payload parsing (text, button replies, list replies, media fallback) and engine response mapping to interactive WhatsApp payloads. |
| [`src/lib/whatsapp/adapter.ts`](file:///d:/gym-whatsapp-agent/src/lib/whatsapp/adapter.ts) | Meta Graph API client with error classification, timeout protection, zero-token logging, and zero-network test mock hooks. |
| [`src/lib/whatsapp/outbound.ts`](file:///d:/gym-whatsapp-agent/src/lib/whatsapp/outbound.ts) | Transactional outbox service tracking `OutboundWhatsAppMessage` states (`PENDING`, `SENT`, `DELIVERED`, `READ`, `FAILED`). |
| [`src/lib/whatsapp/index.ts`](file:///d:/gym-whatsapp-agent/src/lib/whatsapp/index.ts) | Clean barrel export for the entire WhatsApp subsystem. |

### API Routes & Scripts

| File | Purpose |
|---|---|
| [`src/app/api/webhook/whatsapp/route.ts`](file:///d:/gym-whatsapp-agent/src/app/api/webhook/whatsapp/route.ts) | Next.js 16 App Router Route Handler implementing `GET` verification and `POST` signed event ingestion. |
| [`scripts/test-whatsapp-integration.ts`](file:///d:/gym-whatsapp-agent/scripts/test-whatsapp-integration.ts) | Comprehensive automated test suite covering all 20 required scenarios. |
| [`.env.example`](file:///d:/gym-whatsapp-agent/.env.example) | Complete template documenting Meta secrets, verify tokens, encryption keys, and database URLs. |

### Modified Files

- [`src/lib/conversation/types.ts`](file:///d:/gym-whatsapp-agent/src/lib/conversation/types.ts): Added optional `integrationId?: string` to `InboundMessagePayload`.
- [`src/lib/conversation/idempotency.ts`](file:///d:/gym-whatsapp-agent/src/lib/conversation/idempotency.ts): Updated `checkAndRecordInboundMessage` to accept and prioritize explicit `integrationId`.
- [`src/lib/conversation/engine.ts`](file:///d:/gym-whatsapp-agent/src/lib/conversation/engine.ts): Updated `processInboundMessage` to forward `integrationId`.
- [`scripts/test-conversation-engine.ts`](file:///d:/gym-whatsapp-agent/scripts/test-conversation-engine.ts): Ensured published questionnaire version is guaranteed before active-session version invariance tests run.
- [`scripts/test-chatbot-setup.ts`](file:///d:/gym-whatsapp-agent/scripts/test-chatbot-setup.ts): Ensured published demo versions are restored upon teardown.
- [`.gitignore`](file:///d:/gym-whatsapp-agent/.gitignore): Allowed tracking of `.env.example`.

---

## 3. Webhook Endpoints & Security

### GET Webhook Verification Handshake
- **Route:** `GET /api/webhook/whatsapp`
- **Specification:** When configured in Meta's Developer Dashboard, Meta sends:
  - `hub.mode`: Must equal `"subscribe"`.
  - `hub.verify_token`: Must match `WHATSAPP_VERIFY_TOKEN`.
  - `hub.challenge`: Arbitrary numeric/alphanumeric string generated by Meta.
- **Response:**
  - Valid: Returns `HTTP 200` with the plain text `hub.challenge`.
  - Invalid: Returns `HTTP 403 Forbidden` with `"Forbidden: Invalid verify token or mode"`.

### POST Event Ingestion & Signature Verification
- **Route:** `POST /api/webhook/whatsapp`
- **Size Guard:** Enforces a payload ceiling of 512 KB before buffering.
- **HMAC SHA-256 Signature Verification:**
  - Reads raw bytes directly (`await request.arrayBuffer()`).
  - Computes HMAC-SHA256 using `WHATSAPP_APP_SECRET`.
  - Compares the computed digest against the stripped `X-Hub-Signature-256` header (`sha256=...`).
  - Uses `crypto.timingSafeEqual` to eliminate timing attack vectors.
  - Returns `HTTP 401 Unauthorized` if the header is missing, malformed, or mismatching.
- **Defense in Depth:** Production rejects unauthenticated requests immediately. Testing uses mocked signers rather than bypassing production security.

---

## 4. Multi-Tenant Resolution Strategy

In a multi-tenant SaaS architecture where gyms connect their own WhatsApp Business Numbers, tenant selection must never rely on untrusted caller inputs:

```
Meta Webhook Payload
  └── entry[]
        └── changes[]
              └── value
                    └── metadata
                          └── phone_number_id (e.g., "104829104810294")
```

1. **Database Lookup:**
   ```typescript
   const integration = await prisma.whatsAppIntegration.findUnique({
     where: { phoneNumberId },
     include: { gym: { select: { id: true, name: true, slug: true, status: true } } },
   });
   ```
2. **Strict Guardrails:**
   - **Unknown Integration:** If `phoneNumberId` is not registered, logs a safe diagnostic and returns `HTTP 200` (so Meta does not retry indefinitely). No database mutations occur.
   - **Disabled Integration:** If `integration.isActive === false`, processing terminates immediately.
   - **Inactive Gym:** If `integration.gym.status !== "ACTIVE"`, processing terminates immediately.
   - **Zero Trust:** Tenant ID is never read from message content, customer phone number, or URL query parameters.

---

## 5. Inbound Payload Processing & Normalization

The adapter normalizes inbound Meta payloads into the Phase 4 `InboundMessagePayload`:

### Supported Input Types
1. **Text Messages (`type: "text"`):**
   - Extracted directly from `message.text.body`.
2. **Interactive Reply Buttons (`type: "interactive"`, `interactive.type: "button_reply"`):**
   - The button's `id` is extracted as the answer (with fallback to `title`).
3. **Interactive List Rows (`type: "interactive"`, `interactive.type: "list_reply"`):**
   - The selected row's `id` is extracted as the answer (with fallback to `title`).
4. **Unsupported Media (`image`, `video`, `audio`, `document`, `sticker`, `location`, `contacts`):**
   - Transformed into a friendly text prompt (e.g., `"[Image message received. Antigravity cannot view image attachments. Please reply with text or select an option.]"`).
   - Prevents unneeded network bandwidth and storage of external media files.

### Phone Number Normalization
- Sender numbers (`message.from`) are stripped of spaces, dashes, and local formatting, and normalized into E.164 format (e.g., `+919999900001`) via [`normalizePhoneE164`](file:///d:/gym-whatsapp-agent/src/lib/conversation/phone.ts).

---

## 6. Outbound Messaging & Transactional Outbox

To prevent duplicate messages and ensure resilient delivery, GymFlow uses a **Transactional Outbox Pattern**:

```
Engine Outbound Messages
         │
         ▼
Derive Deterministic Idempotency Key: `${inboundProviderMessageId}_${idx}`
         │
         ▼
Upsert OutboundWhatsAppMessage (Status: PENDING)
         │
         ▼
Decrypt Gym Access Token (AES-256-GCM)
         │
         ▼
Dispatch via Meta Graph API (POST /v22.0/{phoneNumberId}/messages)
    ├── Success: Update status to SENT, record Meta's provider wamid
    └── Failure: Update status to FAILED, record error diagnosis without crashing
```

### Outbound Interactive Formatting
Meta enforces strict character and count constraints for interactive messaging:
- **Buttons (`button`):**
  - Allowed when quick replies count is between **1 and 3**.
  - Title character length <= **20 characters**.
  - Body length <= **1024 characters**.
- **Lists (`list`):**
  - Allowed when quick replies count is between **4 and 10**.
  - Row title length <= **24 characters**.
  - Body length <= **1024 characters**.
- **Safe Text Fallback:**
  - If options exceed 10, titles exceed limits, or body exceeds 1024 characters, the adapter automatically converts options into a numbered text menu (e.g., `1. Option A\n2. Option B`) ensuring compliance across all devices.

---

## 7. Delivery & Status Receipt Processing

Meta sends delivery updates in the same webhook under `entry[].changes[].value.statuses[]`:
- Status values: `sent`, `delivered`, `read`, `failed`.
- Handler: [`updateOutboundMessageStatus`](file:///d:/gym-whatsapp-agent/src/lib/whatsapp/outbound.ts#L155) updates the corresponding `OutboundWhatsAppMessage` using `providerMessageId: status.id`.
- **Zero Engine Side-Effects:** Status updates are strictly isolated; they never invoke `processInboundMessage`, never create leads or enquiry sessions, and never mutate customer questionnaires.

---

## 8. Credential Storage & Encryption at Rest

Gym access tokens are encrypted before storage in the database:
- **Algorithm:** AES-256-GCM (Authenticated Encryption).
- **Format:** `iv:authTag:encryptedData` (hex-encoded).
- **Key Source:** `WHATSAPP_TOKEN_ENCRYPTION_KEY` (32-byte / 64 hex characters).
- **Protection:** Plaintext tokens are never stored in the database, never returned to browser bundles, and never logged in server output.

---

## 9. Environment Configuration

The following variables must be configured in `.env`:

```env
# Database Connection (Neon PostgreSQL)
DATABASE_URL="postgresql://user:password@ep-example.neon.tech/gymflow?sslmode=verify-full"

# Meta WhatsApp Cloud API Credentials
WHATSAPP_APP_SECRET="your_meta_app_secret"
WHATSAPP_VERIFY_TOKEN="your_custom_webhook_verify_token"
WHATSAPP_GRAPH_API_VERSION="v22.0"
WHATSAPP_API_BASE_URL="https://graph.facebook.com"

# Symmetric Key for AES-256-GCM Token Encryption (64 hex characters)
WHATSAPP_TOKEN_ENCRYPTION_KEY="0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"

# Public URL of Application
NEXT_PUBLIC_APP_URL="https://gymflow.example.com"
```

A template with full documentation is available in [`.env.example`](file:///d:/gym-whatsapp-agent/.env.example).

---

## 10. Automated Verification & Test Results

### Suite 1: WhatsApp Cloud API Integration (`scripts/test-whatsapp-integration.ts`)

| Scenario | Tested Requirement | Result |
|---|---|---|
| **Test 1** | Valid GET Webhook Verification Handshake | `PASS` (Echoes challenge with 200 OK) |
| **Test 2** | Invalid Verification Token | `PASS` (Rejected with 403 Forbidden) |
| **Test 3** | Valid POST HMAC-SHA256 Signature Verification | `PASS` (Constant-time verification succeeds) |
| **Test 4** | Invalid or Missing POST Signature | `PASS` (Rejected with 401 Unauthorized) |
| **Test 5** | Malformed JSON Payload Handling | `PASS` (Handled gracefully with 400 Bad Request) |
| **Test 6** | Unknown or Disabled Integration Safety | `PASS` (Ignored safely, 0 DB writes) |
| **Test 7** | Tenant Resolution from Receiving Phone Number ID | `PASS` (Apex Fitness resolved, isolated) |
| **Test 8** | Inbound Text Message Progression | `PASS` (Advances questionnaire session) |
| **Test 9** | Interactive Button/List Reply Parsing | `PASS` (button_reply parsed to FEMALE) |
| **Test 10** | Outbound Payload Mapping (Buttons/Lists/Text) | `PASS` (Conforms to Meta specifications) |
| **Test 11** | Duplicate Inbound Message Idempotency | `PASS` (0 duplicate DB writes on replayed webhook) |
| **Test 12** | Delivery & Read Status Updates | `PASS` (Statuses updated, 0 sessions created) |
| **Test 13** | Failed Graph API Request Handling | `PASS` (Outbox status set to FAILED, no crash) |
| **Test 14** | Outbound Gym Credentials & Phone Number ID Scoping | `PASS` (Pulse Gym credentials isolated) |
| **Test 15** | Cross-Gym Credential & Data Isolation | `PASS` (AES-256-GCM encrypted and partitioned) |
| **Test 16** | Out-of-Order / Repeated Events State Preservation | `PASS` (Session cursor and answers preserved) |
| **Test 17** | Durable Outbox Delivery Tracking | `PASS` (Transitioned SENT -> DELIVERED) |
| **Test 18** | Disabled Integration Cannot Send Messages | `PASS` (Dispatch blocked for inactive gym) |
| **Test 19** | Unsupported Media Message Safe Fallback | `PASS` (Friendly fallback notice sent) |
| **Test 20** | Zero Real External HTTP Calls Made During Tests | `PASS` (100% mocked Graph API calls) |

### Suite 2: Regression & Tenant Scoping Tests

| Test Script | Execution Command | Result |
|---|---|---|
| Conversation Engine (15 tests) | `npx tsx scripts/test-conversation-engine.ts` | `PASS (15/15 passed)` |
| Multi-Tenant Isolation | `npx tsx scripts/test-tenant-isolation.ts` | `PASS` |
| Lead Actions & Transitions | `npx tsx scripts/test-lead-actions.ts` | `PASS` |
| Leads Page Scoping & Metrics | `npx tsx scripts/test-leads-page.ts` | `PASS` |
| Membership Plan Actions | `npx tsx scripts/test-plan-actions.ts` | `PASS` |
| Trial Request Actions | `npx tsx scripts/test-trial-actions.ts` | `PASS` |
| Chatbot Setup & Preview | `npx tsx scripts/test-chatbot-setup.ts` | `PASS` |
| TypeScript Compilation | `npx tsc --noEmit` | `PASS (0 errors)` |
| ESLint Check | `npm run lint` | `PASS (0 errors, 0 warnings)` |
| Next.js Production Build | `npm run build` | `PASS (Turbopack production bundle)` |

---

## 11. Meta Developer Dashboard Setup Guide

To connect a live WhatsApp Business account to GymFlow:

### Step 1: Create Meta Business App
1. Go to [Meta for Developers](https://developers.facebook.com/).
2. Click **Create App** > Choose **Business** app type.
3. Under Add Products, add **WhatsApp**.

### Step 2: Configure Webhook
1. Go to **WhatsApp > Configuration > Webhook**.
2. Click **Edit**:
   - **Callback URL:** `https://<your-domain>/api/webhook/whatsapp`
   - **Verify Token:** Match the string in your production `WHATSAPP_VERIFY_TOKEN`.
3. Click **Verify and Save**. Meta sends a `GET` request to verify the handshake.
4. Under **Webhook Fields**, click **Manage** and subscribe to **`messages`**.

### Step 3: Obtain Credentials
1. Go to **App Settings > Basic**. Copy the **App Secret** to `WHATSAPP_APP_SECRET`.
2. Go to **WhatsApp > API Setup**:
   - Select your registered phone number.
   - Note the **Phone Number ID** (e.g. `104829104810294`).
3. In Meta Business Manager, create a **Permanent System User Token** with permissions:
   - `whatsapp_business_messaging`
   - `whatsapp_business_management`

### Step 4: Register Gym Integration in GymFlow
Encrypt the token and insert the record into PostgreSQL:

```typescript
import { encryptIntegrationToken } from "@/lib/whatsapp";
import { prisma } from "@/lib/prisma";

await prisma.whatsAppIntegration.create({
  data: {
    gymId: "target_gym_id",
    phoneNumberId: "meta_phone_number_id",
    displayPhoneNumber: "+15551234567",
    encryptedToken: encryptIntegrationToken("EAAB...your_system_user_token"),
    isActive: true,
  },
});
```

---

## 12. Known Limitations & Production Considerations

1. **Meta 24-Hour Messaging Policy:**
   - Free-form replies can only be sent within **24 hours** of the customer's last incoming message. Business-initiated contact outside this window requires pre-approved Meta Template Messages.
2. **Interactive Choices Limits:**
   - Quick reply buttons are limited by Meta to **3 options** (max 20 characters per label).
   - List options are limited to **10 items** (max 24 characters per label).
   - The adapter automatically falls back to clean numbered text prompts whenever these limits are exceeded.
3. **At-Least-Once Delivery & Network Partitions:**
   - If network connectivity fails between committing conversation state and completing Meta's API call, Meta may retry the webhook. Our inbound idempotency layer guarantees the conversation engine will not run twice or create duplicate database records.
4. **Prompt Webhook Acknowledgement:**
   - Meta expects webhooks to return `HTTP 200` within 3–5 seconds. If higher message volumes occur in the future, an asynchronous queue worker (e.g., BullMQ, pg-boss) can be introduced to decouple webhook ingestion from outbound HTTP dispatch.
