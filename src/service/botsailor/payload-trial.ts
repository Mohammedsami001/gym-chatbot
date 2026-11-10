import type { BotSailorInboundPayload, ParsedBotSailorData } from "@/lib/botsailor/types";
import { resolveTrialDateTime } from "@/lib/botsailor/activity-matcher";
import { asString, getNormalizedProperty } from "./constants-and-errors";

export function extractTrialBookingFromPayload(
  body: BotSailorInboundPayload,
  anyBody: Record<string, unknown>,
  freshCustomFields: Record<string, unknown> | null
): ParsedBotSailorData["trialBooking"] {
  const explicitTrialDate =
    asString(
      getNormalizedProperty(
        body.answers,
        "trial_date",
        "appointment_date",
        "booking_date",
        "trial_requested_for",
        "trial_day"
      )
    ) ||
    asString(
      getNormalizedProperty(
        body.input_data,
        "trial_date",
        "appointment_date",
        "booking_date",
        "trial_requested_for",
        "trial_day"
      )
    ) ||
    asString(
      getNormalizedProperty(
        anyBody.form_data,
        "trial_date",
        "appointment_date",
        "booking_date",
        "trial_requested_for",
        "trial_day"
      )
    ) ||
    asString(
      getNormalizedProperty(
        body.variables,
        "trial_date",
        "appointment_date",
        "booking_date",
        "trial_requested_for",
        "trial_day"
      )
    ) ||
    (freshCustomFields
      ? asString(
          getNormalizedProperty(
            freshCustomFields,
            "trial_date",
            "appointment_date",
            "booking_date",
            "trial_requested_for",
            "trial_day"
          )
        )
      : null) ||
    body.trial_date ||
    body.appointment_date ||
    body.trial_requested_for ||
    asString(body.booking_date) ||
    (typeof body.custom_fields?.trial_date === "string" ? body.custom_fields.trial_date : null) ||
    (typeof body.custom_fields?.appointment_date === "string"
      ? body.custom_fields.appointment_date
      : null) ||
    (typeof body.custom_fields?.booking_date === "string"
      ? body.custom_fields.booking_date
      : null) ||
    (typeof body.answers?.trial_date === "string" ? body.answers.trial_date : null);

  const fallbackDate =
    asString(getNormalizedProperty(body.answers, "date", "preferred_date")) ||
    asString(getNormalizedProperty(body.input_data, "date", "preferred_date")) ||
    asString(getNormalizedProperty(anyBody.form_data, "date", "preferred_date")) ||
    asString(getNormalizedProperty(body.variables, "date", "preferred_date")) ||
    (freshCustomFields
      ? asString(getNormalizedProperty(freshCustomFields, "date", "preferred_date"))
      : null) ||
    asString(body.date) ||
    asString(body.preferred_date) ||
    (typeof body.custom_fields?.date === "string" ? body.custom_fields.date : null) ||
    (typeof body.custom_fields?.preferred_date === "string"
      ? body.custom_fields.preferred_date
      : null) ||
    (typeof body.answers?.date === "string" ? body.answers.date : null);

  const rawTrialSlot =
    asString(
      getNormalizedProperty(
        body.answers,
        "trial_slot",
        "slot",
        "time_slot",
        "preferred_slot",
        "preferred_time",
        "trial_time"
      )
    ) ||
    asString(
      getNormalizedProperty(
        body.input_data,
        "trial_slot",
        "slot",
        "time_slot",
        "preferred_slot",
        "preferred_time",
        "trial_time"
      )
    ) ||
    asString(
      getNormalizedProperty(
        anyBody.form_data,
        "trial_slot",
        "slot",
        "time_slot",
        "preferred_slot",
        "preferred_time",
        "trial_time"
      )
    ) ||
    asString(
      getNormalizedProperty(
        body.variables,
        "trial_slot",
        "slot",
        "time_slot",
        "preferred_slot",
        "preferred_time",
        "trial_time"
      )
    ) ||
    (freshCustomFields
      ? asString(
          getNormalizedProperty(
            freshCustomFields,
            "trial_slot",
            "slot",
            "time_slot",
            "preferred_slot",
            "preferred_time",
            "trial_time"
          )
        )
      : null) ||
    body.trial_slot ||
    body.slot ||
    body.time_slot ||
    asString(body.preferred_slot) ||
    body.preferred_time ||
    (typeof body.custom_fields?.trial_slot === "string" ? body.custom_fields.trial_slot : null) ||
    (typeof body.custom_fields?.slot === "string" ? body.custom_fields.slot : null) ||
    (typeof body.custom_fields?.time_slot === "string" ? body.custom_fields.time_slot : null) ||
    (typeof body.custom_fields?.preferred_slot === "string"
      ? body.custom_fields.preferred_slot
      : null) ||
    (typeof body.custom_fields?.preferred_time === "string"
      ? body.custom_fields.preferred_time
      : null);

  const isExplicitTrialRequested = Boolean(
    explicitTrialDate ||
    body.trial_slot ||
    body.custom_fields?.trial_slot ||
    (freshCustomFields && getNormalizedProperty(freshCustomFields, "trial_slot", "trialslot")) ||
    body.book_trial === true ||
    body.trial_booked === true ||
    freshCustomFields?.book_trial === true ||
    freshCustomFields?.trial_booked === true ||
    (typeof freshCustomFields?.trial === "string" &&
      ["yes", "true", "booked"].includes(freshCustomFields.trial.toLowerCase())) ||
    body.custom_fields?.book_trial === true ||
    body.custom_fields?.trial_booked === true ||
    (typeof body.custom_fields?.trial === "string" &&
      ["yes", "true", "booked"].includes(body.custom_fields.trial.toLowerCase()))
  );

  if (!isExplicitTrialRequested) {
    return null;
  }

  const rawTrialDate = explicitTrialDate || fallbackDate;
  const effectiveSlot =
    rawTrialSlot ||
    body.time_slot ||
    body.preferred_time ||
    (typeof body.custom_fields?.time_slot === "string" ? body.custom_fields.time_slot : null) ||
    (typeof body.custom_fields?.preferred_time === "string"
      ? body.custom_fields.preferred_time
      : null) ||
    null;

  const trialNotes =
    body.trial_notes ||
    body.notes ||
    (typeof body.custom_fields?.notes === "string" ? body.custom_fields.notes : undefined);

  const requestedFor = resolveTrialDateTime(rawTrialDate, effectiveSlot);

  return {
    requestedFor,
    slot: effectiveSlot || undefined,
    notes:
      typeof trialNotes === "string"
        ? trialNotes
        : effectiveSlot
          ? `Slot: ${effectiveSlot}`
          : undefined,
  };
}
