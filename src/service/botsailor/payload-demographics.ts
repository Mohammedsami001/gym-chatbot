import type { BotSailorEventType, BotSailorInboundPayload } from "@/lib/botsailor/types";
import { validateCustomerName } from "@/lib/conversation/question-flow";
import { parseAge, parseGender } from "@/service/parsers/customer-fields";
import {
  EXCLUDED_ANSWER_KEYS,
  getNormalizedProperty,
  MAX_ANSWER_KEY_LENGTH,
  MAX_ANSWER_VALUE_LENGTH,
  MAX_ANSWERS_COUNT,
} from "./constants-and-errors";

export function extractCustomFieldsSnapshot(
  persistentSubscriberFields: Record<string, unknown> | null,
  freshCustomFields: Record<string, unknown> | null
): Record<string, unknown> {
  const subscriberCustomFields: Record<string, unknown> = {};
  const rawCustomFields = persistentSubscriberFields || freshCustomFields;
  if (rawCustomFields && typeof rawCustomFields === "object" && !Array.isArray(rawCustomFields)) {
    for (const [k, v] of Object.entries(rawCustomFields)) {
      if (Object.keys(subscriberCustomFields).length >= MAX_ANSWERS_COUNT) break;
      if (v !== undefined && v !== null && v !== "") {
        const cleanKey = k
          .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
          .toLowerCase()
          .trim()
          .replace(/[\s\-]/g, "_")
          .slice(0, MAX_ANSWER_KEY_LENGTH);
        const collapsedKey = k.toLowerCase().replace(/[^a-z0-9]/g, "");
        if (!EXCLUDED_ANSWER_KEYS.has(cleanKey) && !EXCLUDED_ANSWER_KEYS.has(collapsedKey)) {
          let safeVal: unknown = v;
          if (typeof v === "string") {
            safeVal = v.slice(0, MAX_ANSWER_VALUE_LENGTH);
          } else if (typeof v !== "number" && typeof v !== "boolean") {
            safeVal = JSON.stringify(v).slice(0, MAX_ANSWER_VALUE_LENGTH);
          }
          subscriberCustomFields[cleanKey] = safeVal;
        }
      }
    }
  }
  return subscriberCustomFields;
}

export function extractDemographicsAndGoals(params: {
  body: BotSailorInboundPayload;
  anyBody: Record<string, unknown>;
  subscriber: Record<string, unknown> | null;
  contact: Record<string, unknown> | null;
  freshCustomFields: Record<string, unknown> | null;
  persistentSubscriberFields: Record<string, unknown> | null;
  eventType: BotSailorEventType;
  isExplicitFlowSubmission: boolean;
}) {
  const {
    body,
    anyBody,
    subscriber,
    contact,
    freshCustomFields,
    persistentSubscriberFields,
    eventType,
    isExplicitFlowSubmission,
  } = params;

  let submittedName: string | null = null;
  const rawSubmittedName =
    getNormalizedProperty(body.answers, "name", "full_name", "customer_name", "user_name") ||
    (getNormalizedProperty(body.answers, "first_name")
      ? `${getNormalizedProperty(body.answers, "first_name")} ${getNormalizedProperty(body.answers, "last_name") || ""}`.trim()
      : null) ||
    getNormalizedProperty(body.input_data, "name", "full_name", "customer_name", "user_name") ||
    getNormalizedProperty(anyBody.form_data, "name", "full_name", "customer_name", "user_name") ||
    getNormalizedProperty(body.variables, "name", "full_name", "customer_name", "user_name") ||
    body.name ||
    body.full_name ||
    body.customer_name ||
    (isExplicitFlowSubmission && freshCustomFields
      ? getNormalizedProperty(
          freshCustomFields,
          "name",
          "full_name",
          "customer_name",
          "user_name"
        ) ||
        (getNormalizedProperty(freshCustomFields, "first_name")
          ? `${getNormalizedProperty(freshCustomFields, "first_name")} ${getNormalizedProperty(freshCustomFields, "last_name") || ""}`.trim()
          : null)
      : null) ||
    (eventType === "CUSTOMER_DETAILS_SUBMISSION" && body.first_name && body.last_name
      ? `${body.first_name} ${body.last_name}`.trim()
      : null);

  if (rawSubmittedName && typeof rawSubmittedName === "string") {
    const check = validateCustomerName(rawSubmittedName);
    if (check.isValid && check.name) {
      submittedName = check.name;
    }
  }

  let name: string | null = submittedName;
  if (!name) {
    const rawFallbackName =
      (freshCustomFields
        ? getNormalizedProperty(freshCustomFields, "name", "full_name") ||
          (getNormalizedProperty(freshCustomFields, "first_name")
            ? `${getNormalizedProperty(freshCustomFields, "first_name")} ${getNormalizedProperty(freshCustomFields, "last_name") || ""}`.trim()
            : null)
        : null) ||
      (persistentSubscriberFields
        ? getNormalizedProperty(persistentSubscriberFields, "name", "full_name") ||
          (getNormalizedProperty(persistentSubscriberFields, "first_name")
            ? `${getNormalizedProperty(persistentSubscriberFields, "first_name")} ${getNormalizedProperty(persistentSubscriberFields, "last_name") || ""}`.trim()
            : null)
        : null) ||
      (body.first_name ? `${body.first_name} ${body.last_name || ""}`.trim() : null) ||
      (subscriber?.first_name
        ? `${subscriber.first_name} ${subscriber.last_name || ""}`.trim()
        : null) ||
      subscriber?.name ||
      contact?.name;

    if (rawFallbackName && typeof rawFallbackName === "string") {
      const check = validateCustomerName(rawFallbackName);
      if (check.isValid && check.name) {
        name = check.name;
      }
    }
  }

  const submittedAge =
    parseAge(getNormalizedProperty(body.answers, "age", "customer_age", "user_age")) ??
    parseAge(getNormalizedProperty(body.input_data, "age", "customer_age", "user_age")) ??
    parseAge(getNormalizedProperty(anyBody.form_data, "age", "customer_age", "user_age")) ??
    parseAge(getNormalizedProperty(body.variables, "age", "customer_age", "user_age")) ??
    parseAge(body.age) ??
    (isExplicitFlowSubmission && freshCustomFields
      ? parseAge(getNormalizedProperty(freshCustomFields, "age", "customer_age", "user_age"))
      : null);

  const age =
    submittedAge ??
    (freshCustomFields
      ? parseAge(getNormalizedProperty(freshCustomFields, "age", "customer_age", "user_age"))
      : null) ??
    (persistentSubscriberFields
      ? parseAge(
          getNormalizedProperty(persistentSubscriberFields, "age", "customer_age", "user_age")
        )
      : null) ??
    parseAge(subscriber?.age);

  const submittedGender =
    parseGender(
      getNormalizedProperty(body.answers, "gender", "sex", "customer_gender", "user_gender")
    ) ??
    parseGender(
      getNormalizedProperty(body.input_data, "gender", "sex", "customer_gender", "user_gender")
    ) ??
    parseGender(
      getNormalizedProperty(anyBody.form_data, "gender", "sex", "customer_gender", "user_gender")
    ) ??
    parseGender(
      getNormalizedProperty(body.variables, "gender", "sex", "customer_gender", "user_gender")
    ) ??
    parseGender(body.gender) ??
    (isExplicitFlowSubmission && freshCustomFields
      ? parseGender(
          getNormalizedProperty(
            freshCustomFields,
            "gender",
            "sex",
            "customer_gender",
            "user_gender"
          )
        )
      : null);

  const gender =
    submittedGender ??
    (freshCustomFields
      ? parseGender(
          getNormalizedProperty(
            freshCustomFields,
            "gender",
            "sex",
            "customer_gender",
            "user_gender"
          )
        )
      : null) ??
    (persistentSubscriberFields
      ? parseGender(
          getNormalizedProperty(
            persistentSubscriberFields,
            "gender",
            "sex",
            "customer_gender",
            "user_gender"
          )
        )
      : null) ??
    parseGender(subscriber?.gender);

  const rawSubmittedGoal =
    getNormalizedProperty(
      body.answers,
      "fitness_goal",
      "primary_goal",
      "goal",
      "workout_goal",
      "fitnessgoal"
    ) ||
    getNormalizedProperty(
      body.input_data,
      "fitness_goal",
      "primary_goal",
      "goal",
      "workout_goal",
      "fitnessgoal"
    ) ||
    getNormalizedProperty(
      anyBody.form_data,
      "fitness_goal",
      "primary_goal",
      "goal",
      "workout_goal",
      "fitnessgoal"
    ) ||
    getNormalizedProperty(
      body.variables,
      "fitness_goal",
      "primary_goal",
      "goal",
      "workout_goal",
      "fitnessgoal"
    ) ||
    body.fitness_goal ||
    body.goal ||
    body.primary_goal ||
    (isExplicitFlowSubmission && freshCustomFields
      ? getNormalizedProperty(
          freshCustomFields,
          "fitness_goal",
          "primary_goal",
          "goal",
          "workout_goal",
          "fitnessgoal"
        )
      : null);

  const submittedFitnessGoal =
    typeof rawSubmittedGoal === "string" && rawSubmittedGoal.trim()
      ? rawSubmittedGoal.trim()
      : null;

  const rawFallbackGoal =
    (freshCustomFields
      ? getNormalizedProperty(
          freshCustomFields,
          "fitness_goal",
          "primary_goal",
          "goal",
          "workout_goal"
        )
      : null) ||
    (persistentSubscriberFields
      ? getNormalizedProperty(
          persistentSubscriberFields,
          "fitness_goal",
          "primary_goal",
          "goal",
          "workout_goal"
        )
      : null) ||
    (typeof body.custom_fields?.fitness_goal === "string"
      ? body.custom_fields.fitness_goal
      : null) ||
    (typeof body.custom_fields?.goal === "string" ? body.custom_fields.goal : null) ||
    (typeof body.custom_fields?.primary_goal === "string" ? body.custom_fields.primary_goal : null);

  const fitnessGoal =
    submittedFitnessGoal ||
    (typeof rawFallbackGoal === "string" && rawFallbackGoal.trim() ? rawFallbackGoal.trim() : null);

  const rawSubmittedPlan =
    getNormalizedProperty(
      body.answers,
      "plan",
      "membership_preference",
      "membership_plan",
      "membership",
      "plan_preference"
    ) ||
    getNormalizedProperty(
      body.input_data,
      "plan",
      "membership_preference",
      "membership_plan",
      "membership",
      "plan_preference"
    ) ||
    getNormalizedProperty(
      anyBody.form_data,
      "plan",
      "membership_preference",
      "membership_plan",
      "membership",
      "plan_preference"
    ) ||
    getNormalizedProperty(
      body.variables,
      "plan",
      "membership_preference",
      "membership_plan",
      "membership",
      "plan_preference"
    ) ||
    body.plan ||
    (isExplicitFlowSubmission && freshCustomFields
      ? getNormalizedProperty(
          freshCustomFields,
          "plan",
          "membership_preference",
          "membership_plan",
          "membership",
          "plan_preference"
        )
      : null);

  const submittedPlan =
    typeof rawSubmittedPlan === "string" && rawSubmittedPlan.trim()
      ? rawSubmittedPlan.trim()
      : null;

  return {
    submittedName,
    name,
    submittedAge,
    age,
    submittedGender,
    gender,
    submittedFitnessGoal,
    fitnessGoal,
    submittedPlan,
  };
}
