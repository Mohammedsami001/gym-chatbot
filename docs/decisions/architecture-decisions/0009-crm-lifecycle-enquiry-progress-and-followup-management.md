# ADR-0009: CRM Lead Lifecycle, Monotonic Enquiry Progress & Follow-up Management

- **Status:** Accepted
- **Date:** 2026-11-13
- **Related Implementation:** [`prisma/schema.prisma`](../../../prisma/schema.prisma), [`prisma/migrations/20261113003000_crm_lifecycle_and_followup/migration.sql`](../../../prisma/migrations/20261113003000_crm_lifecycle_and_followup/migration.sql), [`src/types/crm.ts`](../../../src/types/crm.ts), [`src/service/leads/progress-resolver.ts`](../../../src/service/leads/progress-resolver.ts), [`src/service/leads/followup-service.ts`](../../../src/service/leads/followup-service.ts), [`src/service/sessions/lifecycle.ts`](../../../src/service/sessions/lifecycle.ts), [`src/service/botsailor/ingestion-helpers.ts`](../../../src/service/botsailor/ingestion-helpers.ts), [`src/service/botsailor/ingestion.ts`](../../../src/service/botsailor/ingestion.ts), [`src/lib/conversation/customer-lead.ts`](../../../src/lib/conversation/customer-lead.ts), [`src/lib/conversation/trial-service.ts`](../../../src/lib/conversation/trial-service.ts), [`src/lib/conversation/intent-handler.ts`](../../../src/lib/conversation/intent-handler.ts), [`src/lib/lead-mutations.ts`](../../../src/lib/lead-mutations.ts), [`src/app/leads/[leadId]/actions.ts`](../../../src/app/leads/[leadId]/actions.ts), [`src/app/leads/[leadId]/_components/LeadFollowUpCard.tsx`](../../../src/app/leads/[leadId]/_components/LeadFollowUpCard.tsx)

## Context & Problem

Before PR6:

- Lead status (`NEW`, `INTERESTED`, `TRIAL_BOOKED`, `CONVERTED`, `LOST`) and calculated priority (`LOW`, `MEDIUM`, `HIGH`) lacked strict state machine invariants. Ordinary incoming WhatsApp messages or out-of-order webhook deliveries could inadvertently downgrade high-intent leads, reopen staff-marked `LOST` or `CONVERTED` leads, or set leads to `TRIAL_BOOKED` merely on viewing the trial button without an actual booking request.
- The system had no structured, monotonic enquiry stage tracking: there was no way for gym staff to distinguish between leads who only greeted the bot, leads who were actively exploring plans, leads in the middle of questionnaire onboarding, leads who completed personal details, and leads with pending trial bookings.
- When an enquiry session was abandoned (e.g., after 24 hours of inactivity), the lead had no automated follow-up scheduling. Incomplete enquiries went cold without staff visibility, while already converted members or completed questionnaire leads could be mistakenly targeted for manual follow-up.

## Decision

1. **Strict Lead Lifecycle & Monotonic Priority Invariants:**
   - **`NEW`**: Initial greeting or general inquiries without buying intent. Initial `calculatedPriority` is set to `LOW`.
   - **`INTERESTED`**: Exploring membership plans, exploring free trial options, or starting/submitting questionnaire details. Automatically elevates priority to `MEDIUM` (never `HIGH` merely from exploration).
   - **`TRIAL_BOOKED`**: Materialized exclusively when a valid trial booking submission is recorded (`trialDate` provided and unconsumed trial intent present). Advances priority to `HIGH`. Merely clicking the Free Trial button sets status to `INTERESTED`, not `TRIAL_BOOKED`.
   - **`CONVERTED`**: Requires explicit staff confirmation via dashboard conversion action. Automated webhook events never downgrade `CONVERTED` leads.
   - **`LOST`**: Set explicitly by staff. Ordinary incoming messages (`Hi`, button clicks) NEVER reopen `LOST` leads. Only an explicit, valid new trial booking reopens a `LOST` lead to `TRIAL_BOOKED` (logging a `LEAD_REOPENED` activity event).
   - **Priority Monotonicity**: Priority never automatically downgrades (`LOW` < `MEDIUM` < `HIGH`). Explicit staff `priorityOverride` is strictly preserved against automated recalculations.

2. **Monotonic Enquiry Progress Tracking (`EnquiryProgress` enum):**
   - Enforce an ascending rank: `GREETING_ONLY` (1) < `EXPLORING_MEMBERSHIP` (2) < `DETAILS_PENDING` (3) < `DETAILS_SUBMITTED` (4) < `TRIAL_REQUESTED` (5) < `TRIAL_PENDING_CONFIRMATION` (6).
   - [`advanceEnquiryProgress`](../../../src/service/leads/progress-resolver.ts) guarantees that delayed, out-of-order, or repeated webhook messages never regress a lead's or session's enquiry stage.
   - Preserves manual `enquiryProgressOverride` by staff when set.

3. **Automated & Manual Follow-up Management (`FollowUp` model):**
   - **Automated Abandonment Trigger**: When a session is transitioned to `ABANDONED` after 24 hours of inactivity (via cron or on-demand check in [`expireSessionIfInactiveInTx`](../../../src/service/sessions/lifecycle.ts)), [`evaluateAbandonmentFollowUpEligibility`](../../../src/service/leads/followup-service.ts) evaluates eligibility. Only incomplete enquiries (`GREETING_ONLY`, `EXPLORING_MEMBERSHIP`, `DETAILS_PENDING`) receive automated follow-ups. `CONVERTED` leads, leads with completed questionnaire details (`hasCompletedQuestionnaire = true`), and valid trial bookings are strictly exempt.
   - **Idempotency & Deduplication**: Repeated cron runs will not create duplicate follow-up records if an active `PENDING` follow-up already exists for the lead.
   - **Staff Manual Management**: Staff can manually schedule new follow-ups, update notes/due dates, and mark follow-ups as `COMPLETED` via Server Actions (`createFollowUpAction`, `updateFollowUpAction`, `completeFollowUpAction`) guarded by `requireActionAuth()`. Ordinary incoming customer messages do not auto-complete pending follow-ups.
   - **Audit Trail & Attribution**: All staff actions record `completedById`, `completedAt`, timestamps, and audit log entries in `ActivityEvent`.

4. **UI Integration:**
   - Dedicated `LeadFollowUpCard` on `/leads/[leadId]` showing status, due dates, action buttons, note editors, and full chronological follow-up history.
   - Progress and follow-up badges on `/clients` table and client detail drawer.

## Consequences

- **Positive:** Complete deterministic lifecycle management without accidental lead status or priority regression. Incomplete leads get captured automatically for staff re-engagement after 24h abandonment. Staff follow-up actions maintain a reliable, permanent audit trail.
- **Tradeoffs:** Additional database write during session abandonment when a lead is eligible for automated follow-up; mitigated by indexed lookups and deduplication check against existing `PENDING` follow-up records.
