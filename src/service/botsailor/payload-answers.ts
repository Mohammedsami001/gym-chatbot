import type { BotSailorInboundPayload } from "@/lib/botsailor/types";
import {
  EXCLUDED_ANSWER_KEYS,
  MAX_ANSWER_KEY_LENGTH,
  MAX_ANSWER_VALUE_LENGTH,
  MAX_ANSWERS_COUNT,
  RECOGNIZED_QUESTIONNAIRE_KEYS,
} from "./constants-and-errors";

export function extractSubmissionAnswers(params: {
  body: BotSailorInboundPayload;
  anyBody: Record<string, unknown>;
  freshCustomFields: Record<string, unknown> | null;
  isExplicitFlowSubmission: boolean;
  submittedName: string | null;
  submittedAge: number | null;
  submittedGender: string | null;
  submittedFitnessGoal: string | null;
  submittedPlan: string | null;
}): Record<string, unknown> {
  const {
    body,
    anyBody,
    freshCustomFields,
    isExplicitFlowSubmission,
    submittedName,
    submittedAge,
    submittedGender,
    submittedFitnessGoal,
    submittedPlan,
  } = params;

  const answers: Record<string, unknown> = {};
  if (submittedName) answers["customer_name"] = submittedName;
  if (submittedAge) answers["age"] = submittedAge;
  if (submittedGender) answers["gender"] = submittedGender.toLowerCase();
  if (submittedFitnessGoal) {
    answers["primary_goal"] = submittedFitnessGoal;
    answers["fitness_goal"] = submittedFitnessGoal;
  }
  if (submittedPlan) {
    answers["membership_preference"] = submittedPlan;
    answers["plan"] = submittedPlan;
  }

  const dedicatedSources = [
    body.answers,
    body.input_data,
    anyBody.form_data,
    body.variables,
    ...(isExplicitFlowSubmission && freshCustomFields ? [freshCustomFields] : []),
  ];

  for (const source of dedicatedSources) {
    if (!source || typeof source !== "object" || Array.isArray(source)) continue;
    for (const [k, v] of Object.entries(source)) {
      if (Object.keys(answers).length >= MAX_ANSWERS_COUNT) break;
      if (v === undefined || v === null || v === "") continue;

      const cleanKey = k
        .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
        .toLowerCase()
        .trim()
        .replace(/[\s\-]/g, "_")
        .slice(0, MAX_ANSWER_KEY_LENGTH);
      const collapsedKey = k.toLowerCase().replace(/[^a-z0-9]/g, "");

      if (EXCLUDED_ANSWER_KEYS.has(cleanKey) || EXCLUDED_ANSWER_KEYS.has(collapsedKey)) continue;
      if (
        source === freshCustomFields &&
        !RECOGNIZED_QUESTIONNAIRE_KEYS.has(cleanKey) &&
        !RECOGNIZED_QUESTIONNAIRE_KEYS.has(collapsedKey)
      ) {
        continue;
      }

      let safeVal: unknown = v;
      if (typeof v === "string") {
        safeVal = v.slice(0, MAX_ANSWER_VALUE_LENGTH);
      } else if (typeof v === "object") {
        safeVal = JSON.stringify(v).slice(0, MAX_ANSWER_VALUE_LENGTH);
      }

      if (
        cleanKey === "fitness_goal" ||
        cleanKey === "primary_goal" ||
        cleanKey === "goal" ||
        cleanKey === "fitnessgoal" ||
        cleanKey === "primarygoal" ||
        collapsedKey === "fitnessgoal" ||
        collapsedKey === "primarygoal"
      ) {
        answers["fitness_goal"] = safeVal;
        answers["primary_goal"] = safeVal;
      } else if (
        cleanKey === "plan" ||
        cleanKey === "plan_preference" ||
        cleanKey === "membership" ||
        cleanKey === "membership_preference" ||
        cleanKey === "membership_plan" ||
        cleanKey === "membershippreference" ||
        cleanKey === "membershipplan" ||
        collapsedKey === "membershippreference" ||
        collapsedKey === "membershipplan"
      ) {
        answers["membership_preference"] = safeVal;
        answers["plan"] = safeVal;
      } else if (
        cleanKey === "preferred_time" ||
        cleanKey === "preferred_slot" ||
        cleanKey === "preferredtime" ||
        cleanKey === "preferredslot" ||
        collapsedKey === "preferredtime" ||
        collapsedKey === "preferredslot"
      ) {
        answers["preferred_slot"] = safeVal;
      } else if (
        cleanKey === "workout_days" ||
        cleanKey === "workout_frequency" ||
        cleanKey === "workoutdays" ||
        cleanKey === "workoutfrequency" ||
        collapsedKey === "workoutdays" ||
        collapsedKey === "workoutfrequency"
      ) {
        answers["workout_frequency"] = safeVal;
      } else if (
        cleanKey !== "name" &&
        cleanKey !== "full_name" &&
        cleanKey !== "customer_name" &&
        cleanKey !== "user_name" &&
        cleanKey !== "first_name" &&
        cleanKey !== "last_name" &&
        cleanKey !== "age" &&
        cleanKey !== "gender" &&
        collapsedKey !== "name" &&
        collapsedKey !== "fullname" &&
        collapsedKey !== "customername" &&
        collapsedKey !== "username" &&
        collapsedKey !== "firstname" &&
        collapsedKey !== "lastname" &&
        collapsedKey !== "age" &&
        collapsedKey !== "gender"
      ) {
        answers[cleanKey] = safeVal;
      }
    }
  }

  const flatFieldKeys = [
    "experience_level",
    "experience",
    "workout_frequency",
    "workout_days",
    "preferred_time",
    "preferred_slot",
    "membership_preference",
    "plan_preference",
    "budget",
    "comments",
    "notes",
    "health_conditions",
    "injuries",
    "plan",
  ];

  for (const k of flatFieldKeys) {
    if (Object.keys(answers).length >= MAX_ANSWERS_COUNT) break;
    if (body[k] !== undefined && body[k] !== null && body[k] !== "") {
      const v = body[k];
      const safeVal = typeof v === "string" ? v.slice(0, MAX_ANSWER_VALUE_LENGTH) : v;
      if (k === "plan" && !answers["membership_preference"]) {
        answers["membership_preference"] = safeVal;
      } else if (k === "preferred_time" && !answers["preferred_slot"]) {
        answers["preferred_slot"] = safeVal;
      } else if (k === "workout_days" && !answers["workout_frequency"]) {
        answers["workout_frequency"] = safeVal;
      } else {
        answers[k] = safeVal;
      }
    }
  }

  return answers;
}
