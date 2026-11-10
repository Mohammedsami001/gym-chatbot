# BotSailor WhatsApp Webhook Setup Guide

> [!NOTE]
> **Canonical Specification**: For complete verified post-PR 3 ingestion rules (echo deduplication, subscriber cache quarantine, slang goal preservation, and conversational free-trial booking), see [`docs/integrations/botsailor-integration.md`](./docs/integrations/botsailor-integration.md).
> - **Webhook Endpoint**: `POST /api/webhook/botsailor` (`source=incoming_message` | `button_click` | `customer_details`).
> - **Template Variables**: BotSailor Outbound Webhooks forward mapped subscriber/flow fields directly in JSON; no `{{...}}` curly-bracket syntax is required.

---

## 1. How BotSailor Webhooks Work

BotSailor sends data outward to external URLs via **Outbound Webhooks** configured in the BotSailor dashboard:

1. **Dashboard Interface:** You navigate to **Bot Manager > Outbound Webhook > Create**.
2. **Webhook URL:** You provide the destination URL (e.g. `https://<YOUR_DOMAIN>/api/webhook/botsailor?gym=<slug>&secret=<token>`).
3. **Trigger Type:** You select the event trigger (e.g. general message, button action, or specific User Input Flow).
4. **Field Mapping Panel:** You check or select which subscriber attributes to forward (Phone, Name, Email, Custom Fields). BotSailor automatically bundles these into a standard JSON POST body.

---

## 2. Authentication & Multi-Tenancy

Every incoming webhook request must authenticate using the shared secret configured in your environment (`BOTSAILOR_WEBHOOK_SECRET`).

### Option A: Header Authentication (Recommended where supported)
* Header: `X-BotSailor-Secret`
* Value: `<YOUR_BOTSAILOR_WEBHOOK_SECRET>`

### Option B: Query Parameter Authentication (Fallback for Single-URL Fields)
Because standard BotSailor Outbound Webhook screens provide only a single Webhook URL field without custom header inputs, query string authentication is fully supported:
* URL parameter: `?secret=<YOUR_BOTSAILOR_WEBHOOK_SECRET>`
* *Note: Credentials in query parameters are strictly scrubbed (`[REDACTED]`) before any diagnostic logging.*

### Gym Routing (Multi-Tenant)
* Add `?gym=<gym_slug>` (e.g. `?gym=fitnessclub-test-gym`) to explicitly route incoming leads to a specific gym branch. If omitted, the submission routes to the system's `DEFAULT_GYM_SLUG`.

> [!IMPORTANT]
> In your Vercel Project Environment Variables, ensure `BOTSAILOR_WEBHOOK_SECRET` is enabled for **both Production and Preview** environments if pull request preview deployments are tested.

---

## 3. Configuration Drafts by Event Source

### Configuration 1: Incoming Message Webhook (VERIFIED LIVE)

* **Status:** **VERIFIED** against actual live payloads captured from WhatsApp.
* **Purpose:** First-touch lead capture from customer greetings ("Hi", "Hello") and incoming text.
* **BotSailor Setup:**
  1. Open your WhatsApp Bot configuration in BotSailor.
  2. In general incoming webhook settings, set the Webhook URL:
     ```text
     https://<YOUR_DOMAIN>/api/webhook/botsailor?gym=<gym_slug>&secret=<token>&source=incoming_message
     ```
  3. Enable subscriber phone and message forwarding.
* **Verified Captured Payload Structure:**
  ```json
  {
    "phone": "+919876543210",
    "message": "Hi",
    "name": "Customer Name",
    "custom_fields": {
      "full_name": "Customer Name",
      "age": "28",
      "fitness_goal": "Weight Loss"
    }
  }
  ```
* **GymFlow Processing:**
  - Phone identifies or creates `Customer` and `Lead` (status: `NEW`).
  - Session is initialized as `ACTIVE`.
  - Cached `custom_fields` are stored in subscriber metadata and **never** create fake questionnaire answers in `AnswerHistory`.

---

### Configuration 2: Button-Level Automation (DRAFT — Awaiting Live Verification)

* **Status:** **DRAFT** — Structured based on BotSailor button documentation; awaiting real-world payload capture.
* **Purpose:** Tracking customer button taps (e.g. "Membership Plans", "Book Free Trial", Quick Replies, Menu Items).
* **BotSailor Setup (Draft):**
  1. In BotSailor Visual Flow Builder, select the Button or Quick Reply element.
  2. Set action to send data to webhook URL:
     ```text
     https://<YOUR_DOMAIN>/api/webhook/botsailor?gym=<gym_slug>&secret=<token>&source=button_click
     ```
  3. Map the button identifier and subscriber phone.
* **Expected Payload Structure (Simulated Fixture):**
  ```json
  {
    "phone": "+919876543210",
    "button_text": "Membership Plans",
    "button_payload": "view_plans",
    "menu_title": "Main Menu",
    "action": "button_click"
  }
  ```
* **GymFlow Processing:**
  - Creates or resolves `Customer` and `Lead`.
  - Logs `BOTSAILOR_BUTTON_CLICKED` (or `BOTSAILOR_MENU_SELECTED` if list/menu).
  - Preserves existing `ACTIVE` session and does not write to `AnswerHistory`.

---

### Configuration 3: Customer Details / User Input Flow (DRAFT — Awaiting Live Verification)

* **Status:** **DRAFT** — Structured based on BotSailor User Input Flow documentation; awaiting real-world payload capture.
* **Purpose:** Ingesting completed questionnaire answers, contact forms, or fitness goal surveys.
* **BotSailor Setup (Draft):**
  1. Navigate to **Bot Manager > Data Collection > User Input Flows**.
  2. Create or select the lead qualification questionnaire.
  3. Conclude the flow with an **Outbound Webhook** action:
     ```text
     https://<YOUR_DOMAIN>/api/webhook/botsailor?gym=<gym_slug>&secret=<token>&source=customer_details
     ```
  4. In the field mapping panel, map the questionnaire inputs (`full_name`, `age`, `gender`, `fitness_goal`, `preferred_time`).
* **Expected Payload Structure (Simulated Fixture):**
  ```json
  {
    "phone": "+919876543210",
    "event": "form_submission",
    "action": "flow_completed",
    "answers": {
      "full_name": "Aarav Sharma",
      "age": 29,
      "gender": "male",
      "fitness_goal": "Muscle Gain",
      "workout_frequency": "4 days/week"
    }
  }
  ```
* **GymFlow Processing:**
  - Updates customer demographics from fresh answers only.
  - Saves submitted answers to `AnswerHistory` with revision incrementing.
  - Marks the enquiry session as `COMPLETED`.
  - Logs `BOTSAILOR_QUESTIONNAIRE_COMPLETED` (or `BOTSAILOR_LEAD_UPDATED`).

