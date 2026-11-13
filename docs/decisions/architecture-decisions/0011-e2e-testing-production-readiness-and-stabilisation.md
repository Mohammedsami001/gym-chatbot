# ADR-0011: End-to-End Testing, Production Readiness & System Verification

- **Status:** Accepted
- **Date:** 2026-11-13
- **Related Implementation:**
  - [`scripts/test-pr8-e2e-production-readiness.ts`](../../../scripts/test-pr8-e2e-production-readiness.ts)
  - [`scripts/unit-tests.ts`](../../../scripts/unit-tests.ts)
  - [`scripts/engineering/test-summary.ts`](../../../scripts/engineering/test-summary.ts)
  - [`src/service/botsailor/ingestion.ts`](../../../src/service/botsailor/ingestion.ts)
  - [`src/service/botsailor/ingestion-helpers.ts`](../../../src/service/botsailor/ingestion-helpers.ts)
  - [`src/service/leads/progress-resolver.ts`](../../../src/service/leads/progress-resolver.ts)
  - [`src/service/leads/followup-service.ts`](../../../src/service/leads/followup-service.ts)
  - [`src/app/api/webhook/whatsapp/route.ts`](../../../src/app/api/webhook/whatsapp/route.ts)
  - [`src/app/api/webhook/botsailor/route.ts`](../../../src/app/api/webhook/botsailor/route.ts)

## Context & Problem

Following the completion of PR1 through PR7, the core feature surface of GymFlow was fully built across:
1. Multi-tenant database schema & Prisma 7 data access (PR1)
2. BotSailor webhook ingestion & multi-signal event normalization (PR2)
3. Customer profile precedence, AnswerHistory, and phone extraction (PR3)
4. WhatsApp enquiry session lifecycle & 24h abandonment detection (PR4)
5. Webhook reliability, idempotency, failure tracking, and exponential backoff retry (PR5)
6. Lead CRM lifecycle, staff priority overrides, trial reopening, and follow-up management (PR6)
7. Complete Clients CRM dashboard experience with shadcn/ui components (PR7)

However, to guarantee production readiness and operational reliability:
- We needed comprehensive end-to-end integration verification testing the entire customer journey (Scenarios A through J) against live database fixtures without using mocks as proof of production readiness.
- We needed to verify both WhatsApp ingress paths: BotSailor Outbound Webhooks and Meta WhatsApp Cloud API v22.0.
- We needed to verify that all business invariants—including questionnaire name precedence over WhatsApp pushname, exploratory button clicks vs explicit trial bookings, returning customer multi-session continuity, staff priority override protection, and strict tenant isolation—hold under concurrent, real-world execution.

## Decision

1. **Comprehensive Self-Seeding E2E Verification Suite (`scripts/test-pr8-e2e-production-readiness.ts`):**
   - Implemented an isolated, automated integration test suite that tests Scenarios A through J sequentially against a live PostgreSQL database:
     - **Scenario A (First-Time Customer Greeting):** Verifies that an initial "Hi" webhook automatically creates `Customer`, `Lead`, an `ACTIVE` `EnquirySession`, and initial `ActivityEvent` with immediate reflection in the Clients dashboard.
     - **Scenario B (Membership Enquiry & Plan Exploration):** Verifies that button clicks exploring plans advance enquiry progress to `EXPLORING_MEMBERSHIP`, promote lead status to `INTERESTED`, elevate calculated priority to `MEDIUM`, and log `BOTSAILOR_BUTTON_CLICKED` activities.
     - **Scenario C (Questionnaire Profile Submission & Precedence):** Verifies that answers update `Customer` profile fields, persist historical records in `AnswerHistory`, advance enquiry progress to `DETAILS_SUBMITTED`, and enforce that questionnaire-submitted names strictly take precedence over WhatsApp pushnames.
     - **Scenario D (Free Trial Request vs Button Click Distinction):** Verifies that generic trial button clicks or exploration do not falsely create `TrialRequest` rows, while explicit date/slot bookings transition lead status to `TRIAL_BOOKED`, set priority to `HIGH`, create `TrialRequest`, and advance progress to `TRIAL_REQUESTED`.
     - **Scenario E (Returning Customer Continuity Across Sessions):** Verifies that a returning customer reuses existing `Customer` and `Lead` records while instantiating an isolated fresh `ACTIVE` `EnquirySession`.
     - **Scenario F (24h Inactivity Abandonment & Follow-up Scheduling):** Verifies that running session abandonment transitions inactive sessions ($\ge 24\text{h}$) to `ABANDONED`, automatically creates a pending `FollowUp` for incomplete enquiries, and safely exempts leads with booked trials.
     - **Scenario G (Staff Manual Follow-up Management & Lifecycle):** Verifies that gym staff can create manual follow-ups, update notes, mark follow-ups completed, and that subsequent incoming customer messages do not reopen completed follow-ups.
     - **Scenario H (Lead Lifecycle, Priority Overrides & Trial Reopening):** Verifies that staff-assigned `priorityOverride` values are preserved against incoming message recalculations, `LOST` leads are never reopened by regular chatter, but valid new trial bookings successfully reopen `LOST` leads to `TRIAL_BOOKED` (clearing `closedAt`), while `CONVERTED` leads remain strictly protected.
     - **Scenario I (Webhook Reliability, Idempotency & Meta Cloud API):** Verifies that duplicate BotSailor event IDs are deduplicated with zero duplicate DB mutations, Meta WhatsApp Cloud API webhook verification challenge handshake returns 200, incoming Meta messages create customer and lead records, and invalid HMAC signatures are rejected with 401 Unauthorized.
     - **Scenario J (Clients CRM Dashboard Data Retrieval & Strict Tenant Isolation):** Verifies that `listLeadsForGym` pre-fetches complete relation trees (sessions, activities, follow-ups, trials) and that tenant isolation is strictly enforced (Gym B observes 0 leads, 0 sessions, and 0 metrics for Gym A data).

2. **Database Safety & Synthetic Phone Sandboxing:**
   - Enforced database safety via `ensureSafeTestDatabase()` before any queries.
   - Enforced that all synthetic phone numbers strictly follow the project's sandboxed pattern `+919876508xxx` (`validateSyntheticTestPhones`).
   - Implemented automated fixture teardown in a `finally` block ensuring complete database cleanup post-execution.

3. **Offline State Transition Regression Testing (`scripts/unit-tests.ts`):**
   - Added Test Case 22 covering `computeLeadQualificationUpdates` to verify pure state transition invariants offline without database dependencies.
   - Enforced monotonic progress advancement (`advanceEnquiryProgress`) and terminal state protection (`LOST`/`CONVERTED`).

4. **Integration Suite Registration:**
   - Registered `scripts/test-pr7-clients-dashboard.ts` and `scripts/test-pr8-e2e-production-readiness.ts` into `scripts/engineering/test-summary.ts`.

## Consequences

- **Positive:** GymFlow now possesses end-to-end verification covering all 10 customer journey scenarios, ensuring both BotSailor and Meta Cloud API webhooks operate reliably with full data integrity, session lifecycle enforcement, staff CRM controls, and zero cross-tenant data leakage.
- **Verification Confidence:** All 22 offline unit tests and all 11 PR check gates pass cleanly, establishing confidence for production deployment.

