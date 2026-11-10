---
trigger: model_decision
description: Apply when editing BotSailor webhook parsing, ingestion, demographic resolution, activity matching, trial booking rules, or Prisma/customer data integrity logic under src/service/botsailor/, src/service/parsers/, src/service/leads/, src/lib/botsailor/, or scripts/test-pr*.ts.
---

# BotSailor Webhook & Customer Data Integrity Invariants

1. **Custom Fields Are Profile Snapshots, Not Fresh Answers**: Never treat historical `subscriber.custom_fields` as current questionnaire answers on conversational messages (`INCOMING_MESSAGE` / `BUTTON_CLICK`). Only record `AnswerHistory` rows when an event submits explicit answers or verified conversational replies.
2. **Demographic Provenance Protection**: Never allow casual greetings, button clicks, or imported fallback subscriber profile fields to overwrite explicitly verified `Customer.name`, `age`, or `gender`; similarly, do not let historical `subscriber.custom_fields` block legitimate customer corrections via conversational answers. Keep canonical parsing in [`customer-fields.ts`](../../src/service/parsers/customer-fields.ts) and profile precedence in [`profile-resolver.ts`](../../src/service/leads/profile-resolver.ts).
3. **Explicit Trial Booking Prerequisites**: Never materialize a `TrialRequest` or escalate a lead to `TRIAL_BOOKED` from casual button interest (`"Book free trial"` without a date) or generic form `date` + `preferred_time` keys alone. Require an explicit appointment date paired with unconsumed trial intent or explicit trial booking keys in [`payload-trial.ts`](../../src/service/botsailor/payload-trial.ts) and [`ingestion-persistence.ts`](../../src/service/botsailor/ingestion-persistence.ts).
4. **Closed Lead Protection**: Never allow automated activity replay or follow-up inbound messages to reopen `CONVERTED` or `LOST` leads silently.
5. **Verification**: Always verify BotSailor changes against `npx tsx scripts/test-botsailor-webhook.ts` and `npx tsx scripts/engineering/test-summary.ts --integration --match=test-pr`.
