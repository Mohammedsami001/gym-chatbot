/**
 * Public facade for BotSailor integration services.
 * Implementation split cleanly across focused modules under `src/service/botsailor/`.
 */

export { parseGender, parseAge, parseButtonReplyEcho } from "@/service/parsers/customer-fields";
export { resolveTrialDateTime } from "@/lib/botsailor/activity-matcher";
export {
  MAX_ANSWERS_COUNT,
  MAX_ANSWER_KEY_LENGTH,
  MAX_ANSWER_VALUE_LENGTH,
  MAX_METADATA_MESSAGE_LENGTH,
  MAX_SUBSCRIBER_ID_LENGTH,
  EXCLUDED_ANSWER_KEYS,
  RECOGNIZED_QUESTIONNAIRE_KEYS,
  KNOWN_DIAGNOSTIC_SCHEMA_KEYS,
  isConcreteMembershipPlan,
  getNormalizedProperty,
  BotSailorIngestionError,
} from "@/service/botsailor/constants-and-errors";
export { sanitizeDiagnosticKeyName, extractDiagnosticKeys } from "@/service/botsailor/diagnostics";
export {
  extractExplicitSource,
  checkIsMenuSelection,
  parseEventTimestamp,
  resolveBotSailorClassification,
  classifyBotSailorEvent,
} from "@/service/botsailor/classifier";
export {
  extractAndNormalizeBotSailorPhone,
  extractBotSailorPhoneCandidate,
} from "@/service/botsailor/phone-extractor";
export { parseBotSailorPayload } from "@/service/botsailor/payload-parser";
export {
  validateBotSailorSecret,
  isLeadSubmission,
  resolveGym,
  recordBotSailorFailedActivity,
} from "@/service/botsailor/tenant-resolver";
export { ingestBotSailorSubmission } from "@/service/botsailor/ingestion";
export { getBotSailorIntegrationStats } from "@/service/botsailor/stats";
