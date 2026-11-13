# ADR-0010: Complete Clients CRM Dashboard & Management Experience

- **Status:** Accepted
- **Date:** 2026-11-13
- **Related Implementation:** [`src/app/clients/page.tsx`](../../../src/app/clients/page.tsx), [`src/app/clients/ClientsTable.tsx`](../../../src/app/clients/ClientsTable.tsx), [`src/app/clients/_components/ClientsSummaryCards.tsx`](../../../src/app/clients/_components/ClientsSummaryCards.tsx), [`src/app/clients/_components/ClientsFilterToolbar.tsx`](../../../src/app/clients/_components/ClientsFilterToolbar.tsx), [`src/app/clients/_components/ClientsListTable.tsx`](../../../src/app/clients/_components/ClientsListTable.tsx), [`src/app/clients/_components/ClientsPagination.tsx`](../../../src/app/clients/_components/ClientsPagination.tsx), [`src/app/clients/_components/ClientDetailSheet.tsx`](../../../src/app/clients/_components/ClientDetailSheet.tsx), [`src/app/clients/_components/SheetSessionsSection.tsx`](../../../src/app/clients/_components/SheetSessionsSection.tsx), [`src/app/clients/_components/SheetFollowUpSection.tsx`](../../../src/app/clients/_components/SheetFollowUpSection.tsx), [`src/app/clients/_components/SheetTimelineSection.tsx`](../../../src/app/clients/_components/SheetTimelineSection.tsx), [`src/app/clients/_components/useClientFilters.ts`](../../../src/app/clients/_components/useClientFilters.ts), [`src/app/clients/_components/useClientDialogs.ts`](../../../src/app/clients/_components/useClientDialogs.ts), [`src/service/leads/profile-resolver.ts`](../../../src/service/leads/profile-resolver.ts), [`src/lib/gym-data.ts`](../../../src/lib/gym-data.ts), [`src/runtime/gym-queries.ts`](../../../src/runtime/gym-queries.ts), [`scripts/test-pr7-clients-dashboard.ts`](../../../scripts/test-pr7-clients-dashboard.ts)

## Context & Problem

Prior to PR7:
- The Clients management page ([`/clients`](../../../src/app/clients/page.tsx)) was an MVP table limited to basic client-side text filtering without multi-criteria dropdowns, sorting controls, or pagination.
- `ClientsTable.tsx` had grown to 501 lines, triggering code health line-limit warnings.
- The client detail sheet only displayed basic customer demographics, the latest session's questionnaire answers, and current trial status. Critical context—such as historical enquiry sessions, chronological audit timelines (`ActivityEvent`), and interactive follow-up scheduling/completion—was missing from the sheet, requiring gym staff to navigate away to the dedicated `/leads/[leadId]` page.
- Gym owners had no immediate overview KPI metrics at the top of the `/clients` dashboard.

## Decision

1. **Strict shadcn/ui Component Architecture:**
   - All CRM components strictly adhere to standard shadcn/ui primitives already installed in `@/components/ui/`: `Table`, `Sheet`, `Dialog`, `Tabs`, `DropdownMenu`, `Select`, `Badge`, `Button`, `Input`, `Textarea`, `Card`, and `Skeleton`.
   - Maintained unified typography, Geist font, zinc border palettes, and accessible interaction states without introducing extraneous libraries.

2. **Modular UI Decomposition & $\le 500$-Line Enforcement:**
   - Decomposed `ClientsTable.tsx` into modular, focused components under `src/app/clients/_components/`:
     - [`ClientsSummaryCards.tsx`](../../../src/app/clients/_components/ClientsSummaryCards.tsx) (~100 lines): 5 compact KPI metrics (Total Enquiries, Active Pipeline, Free Trials, Converted Members, Follow-ups Due).
     - [`ClientsFilterToolbar.tsx`](../../../src/app/clients/_components/ClientsFilterToolbar.tsx) (~185 lines): Search input, Status select, Priority select, Follow-up filter select, Sort select, and Reset Filters button.
     - [`ClientsPagination.tsx`](../../../src/app/clients/_components/ClientsPagination.tsx) (~85 lines): Configurable page size (10, 25, 50, 100), item count indicators, and previous/next page navigation.
     - [`ClientsListTable.tsx`](../../../src/app/clients/_components/ClientsListTable.tsx) (~245 lines): Table columns for Customer Name (with initials avatar), WhatsApp Phone, Demographics, Goal & Plan Preference, Lead Status, Priority, Follow-up Status, Last Activity, and Actions.
     - Custom hooks [`useClientFilters.ts`](../../../src/app/clients/_components/useClientFilters.ts) and [`useClientDialogs.ts`](../../../src/app/clients/_components/useClientDialogs.ts) isolating filter/sort/pagination and modal state machines.
     - As a result, [`ClientsTable.tsx`](../../../src/app/clients/ClientsTable.tsx) was reduced from 501 lines to 273 lines.

3. **360° Customer Context Slide-Over Drawer:**
   - Redesigned [`ClientDetailSheet.tsx`](../../../src/app/clients/_components/ClientDetailSheet.tsx) with four tabbed sections:
     - **Overview**: Demographics, Primary Goal, Membership Preference, Joined Plan, Trial Booking actions, and latest questionnaire answers.
     - **Journey** ([`SheetSessionsSection.tsx`](../../../src/app/clients/_components/SheetSessionsSection.tsx)): Full enquiry sessions history (`ACTIVE`, `COMPLETED`, `ABANDONED`) with timestamps and per-session answers.
     - **Follow-ups** ([`SheetFollowUpSection.tsx`](../../../src/app/clients/_components/SheetFollowUpSection.tsx)): Interactive follow-up scheduling, notes management, completion forms, and historical follow-up audit trail.
     - **Timeline** ([`SheetTimelineSection.tsx`](../../../src/app/clients/_components/SheetTimelineSection.tsx)): Chronological activity audit trail (`ActivityEvent`) with event type badges, metadata, and timestamps.

4. **Multi-Criteria Filtering, Sorting & Pagination:**
   - Filter by Lead Status (`ALL`, `NEW`, `INTERESTED`, `TRIAL_BOOKED`, `CONVERTED`, `LOST`, `FOLLOW_UP_DUE`).
   - Filter by Priority (`ALL`, `HIGH`, `MEDIUM`, `LOW`).
   - Filter by Follow-up Requirement (`ALL`, `REQUIRED`, `PENDING`, `COMPLETED`, `NONE`).
   - Sort by Recent Activity, Newest Enquiries, Oldest Enquiries, Priority (High to Low), or Customer Name (A to Z).
   - Instant client-side pagination preventing large table re-rendering bottlenecks.

5. **Data & Query Optimizations:**
   - Extended `listLeadsForGym` in [`src/lib/gym-data.ts`](../../../src/lib/gym-data.ts) to pre-fetch `trialRequests` (up to 5), `activities` (up to 25), `enquirySessions` (up to 5 with answers), `followUps` (up to 5), and `convertedPlan` in a single generational cached query (`gym-leads`), eliminating secondary round-trips when opening drawers.
   - Added canonical `extractMembershipPreference` helper in [`src/service/leads/profile-resolver.ts`](../../../src/service/leads/profile-resolver.ts) prioritizing converted plans, session answers, and activity descriptions.
   - Preserved strict tenant isolation via `requirePageAuth` and `requireActionAuth`.

## Consequences

- **Positive:** Gym staff now have a complete, production-ready CRM experience with immediate 360° visibility into every WhatsApp lead, interactive follow-up handling, multi-criteria filtering, and top-level KPI metrics without leaving `/clients`. All source files remain well under the 500-line limit and all 11 PR gates pass cleanly.
- **Tradeoffs:** Pre-fetching activities and follow-ups within `listLeadsForGym` slightly increases the initial RSC payload size; this is mitigated by bounding related arrays (`take: 5` to `25`) and generational in-memory tenant caching (`gym-leads`, TTL 30s).

