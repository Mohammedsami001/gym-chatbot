# ADR-0003: Dual WhatsApp Channel Architecture (BotSailor + Meta Cloud API)

* **Status:** Accepted *(Reconstructed from codebase & PRs #1–#16 git history on `2026-11-10`)*
* **Origin:** Reconstructed from `src/app/api/webhook/`, `src/lib/botsailor/`, `src/lib/whatsapp/`, `src/lib/conversation/`
* **Related Implementation:** [`src/app/api/webhook/botsailor/route.ts`](../../../src/app/api/webhook/botsailor/route.ts), [`src/app/api/webhook/whatsapp/route.ts`](../../../src/app/api/webhook/whatsapp/route.ts)

## Context & Problem
GymFlow originally built an internal WhatsApp Cloud API conversation engine + transactional outbox (`/api/webhook/whatsapp`) driven by dashboard-configured `QuestionnaireVersion` flows. In live gym operations, onboarding also adopted BotSailor's visual WhatsApp flow builder forwarding outbound webhooks (`/api/webhook/botsailor`) for greetings, button taps, User Input Flows, and free-trial conversations.

## Decision
Maintain both ingestion channels side by side sharing the same core `Customer`, `Lead`, `EnquirySession`, `AnswerHistory`, `TrialRequest`, and `ActivityEvent` tables:
1. **Direct Meta Cloud API (`/api/webhook/whatsapp`)**: GymFlow drives outbound questions & plan matching deterministically via `conversation/engine.ts` + `whatsapp/outbound.ts`.
2. **BotSailor Webhooks (`/api/webhook/botsailor`)**: BotSailor manages the conversational chat UI while forwarding event webhooks (`incoming_message`, `button_click`, `customer_details`) into `botsailor/service.ts` with verified-form vs cached-subscriber isolation, echo deduplication, and conversational trial intent consumption.

## Consequences
* **Positive:** Gyms can onboard quickly via BotSailor or connect directly via Meta Cloud API without changing CRM screens (`/clients`, `/leads/[leadId]`, `/trials`).
* **Tradeoffs / Debt Discovered:** BotSailor ingestion evolved rapidly into a 2,984-line `service.ts` file that duplicated some phone/gender/age/trial helpers instead of sharing repository & parser primitives with `src/lib/conversation/` (targeted for Stage 2B & Stage 4 unification).
