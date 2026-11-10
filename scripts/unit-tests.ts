import assert from "node:assert/strict";
import crypto from "node:crypto";

import { normalizePhoneE164, isValidPhoneE164 } from "../src/lib/conversation/phone";
import {
  parseGender,
  parseAge,
  parseAgeFromText,
  parseButtonReplyEcho,
} from "../src/service/parsers/customer-fields";
import {
  isFitnessGoalText,
  normalizeFitnessGoal,
  isMembershipPlanText,
  isCustomerNameText,
  isTrialIntentText,
  parseDateFromText,
  parseSlotFromText,
  resolveTrialDateTime,
} from "../src/lib/botsailor/activity-matcher";
import {
  parseBotSailorPayload,
  resolveBotSailorClassification,
  extractDiagnosticKeys,
  validateBotSailorSecret,
  BotSailorIngestionError,
} from "../src/lib/botsailor/service";
import { hashPassword, verifyPassword } from "../src/lib/auth/password";
import { assertGymOwnership } from "../src/lib/auth/ownership";
import {
  getInitialQuestionnaireConfig,
  validateQuestionnaireConfig,
  validateAnswerForQuestion,
  isQuestionVisibleInPreview,
} from "../src/lib/chatbot-schema";
import {
  encryptIntegrationToken,
  decryptIntegrationToken,
  verifyMetaWebhookSignature,
} from "../src/lib/whatsapp/crypto";
import { sendWhatsAppCloudApiMessage } from "../src/lib/whatsapp/adapter";
import { sanitizeLogContext } from "../src/service/providers";
import { resolveCustomerProfileDisplay } from "../src/service/leads/profile-resolver";

interface TestCase {
  name: string;
  fn: () => void | Promise<void>;
}

const tests: TestCase[] = [];
function test(name: string, fn: () => void | Promise<void>) {
  tests.push({ name, fn });
}

test("phone normalization formats valid Indian and international numbers and rejects invalid ones", () => {
  assert.equal(normalizePhoneE164("9876543210"), "+919876543210");
  assert.equal(normalizePhoneE164("+91 98765-43210"), "+919876543210");
  assert.equal(isValidPhoneE164("+14155552671"), true);
  assert.equal(isValidPhoneE164("N/A"), false);
  assert.throws(() => normalizePhoneE164("not-a-phone"));
});

test("shared customer-field parsers normalize gender, age, and button echoes", () => {
  assert.equal(parseGender("Male"), "MALE");
  assert.equal(parseGender("f"), "FEMALE");
  assert.equal(parseGender("non-binary"), "OTHER");
  assert.equal(parseGender("prefer not to say"), "PREFER_NOT_TO_SAY");
  assert.equal(parseGender("unknown_value"), null);

  assert.equal(parseAge("24"), 24);
  assert.equal(parseAgeFromText("21 yrs"), 21);
  assert.equal(parseAge("10"), null);
  assert.equal(parseAge("9876543210"), null);

  assert.equal(parseButtonReplyEcho("#Button Reply#Book free trial"), "Book free trial");
  assert.equal(parseButtonReplyEcho("#quick_reply:Provide Details"), "Provide Details");
  assert.equal(parseButtonReplyEcho("Hello gym"), null);
});

test("activity-matcher preserves user goal wording and avoids false name/trial matches", () => {
  assert.equal(isFitnessGoalText("Bodyy"), true);
  assert.equal(normalizeFitnessGoal("  Bodyy "), "Bodyy");
  assert.equal(isFitnessGoalText("Do you offer weight loss?"), false);
  assert.equal(isMembershipPlanText("3 months"), true);
  assert.equal(isMembershipPlanText("Muscle mass"), false);
  assert.equal(isCustomerNameText("Asha Patel"), "Asha Patel");
  assert.equal(isCustomerNameText("Pilates"), null);
  assert.equal(isCustomerNameText("Hi"), null);

  assert.equal(isTrialIntentText("Book free trial"), true);
  assert.equal(isTrialIntentText("Hello"), false);
  assert.equal(parseDateFromText("2026-11-15"), "2026-11-15");
  assert.equal(parseSlotFromText("Afternoon"), "Afternoon");
  const dt = resolveTrialDateTime("2026-11-15", "Afternoon");
  assert.equal(dt.getDate(), 15);
  assert.equal(dt.getHours(), 14);
});

test("profile resolver enforces AnswerHistory > Customer > Activity precedence and blocks goal-as-name", () => {
  const resolved = resolveCustomerProfileDisplay({
    customer: { name: "Bodyy", age: 25, gender: "MALE" },
    latestSession: {
      answers: [
        { questionKey: "customer_name", value: "Samina", isCurrent: true },
        { questionKey: "age", value: "21", isCurrent: true },
      ],
    },
    activities: [
      {
        type: "BOTSAILOR_MESSAGE_RECEIVED",
        description: 'Incoming message: "OldName"',
        metadata: { messageText: "OldName" },
      },
    ],
  });
  assert.equal(resolved.name, "Samina");
  assert.equal(resolved.age, 21);
  assert.equal(resolved.gender, "MALE");

  const goalOnlyName = resolveCustomerProfileDisplay({
    customer: { name: "Bodyy", age: null, gender: null },
    latestSession: { answers: [] },
    activities: [],
  });
  assert.equal(goalOnlyName.name, null);
});

test("BotSailor parser isolates cached subscriber custom_fields and scrubs secrets", () => {
  const parsed = parseBotSailorPayload(
    {
      phone: "+919876501234",
      message: "Hi",
      secret: "top_secret_val",
      subscriber: {
        custom_fields: {
          fitness_goal: "Old Historical Goal",
          age: 29,
        },
      },
    },
    new URLSearchParams("source=incoming_message")
  );

  assert.equal(parsed.eventType, "INCOMING_MESSAGE");
  assert.equal(parsed.sourceType, "incoming_message");
  assert.equal(Object.keys(parsed.answers).length, 0);
  assert.equal(parsed.age, 29);
  assert.equal(parsed.rawPayload.secret, "[REDACTED]");

  const formNoTrial = parseBotSailorPayload(
    {
      phone: "+919876501234",
      event: "form_submission",
      answers: {
        date: "2026-11-20",
        preferred_time: "Afternoon",
        fitness_goal: "Strength",
      },
    },
    new URLSearchParams("source=customer_details")
  );
  assert.equal(formNoTrial.eventType, "CUSTOMER_DETAILS_SUBMISSION");
  assert.equal(formNoTrial.trialBooking, null);

  assert.throws(
    () => parseBotSailorPayload({ message: "no phone here" }),
    (err: unknown) => err instanceof BotSailorIngestionError && err.statusCode === 400
  );

  const diagKeys = extractDiagnosticKeys({
    phone: "+919876501234",
    secret_token: "abc",
    customer_secret_answer: "xyz",
  });
  assert.ok(!diagKeys.topLevel.includes("secret_token"));

  const prevSecret = process.env.BOTSAILOR_WEBHOOK_SECRET;
  process.env.BOTSAILOR_WEBHOOK_SECRET = "unit_test_secret_123";
  assert.equal(validateBotSailorSecret("unit_test_secret_123"), true);
  assert.equal(validateBotSailorSecret("wrong_secret"), false);
  process.env.BOTSAILOR_WEBHOOK_SECRET = prevSecret;

  const cls = resolveBotSailorClassification(
    { message: "#Button Reply#Membership Plans" },
    { message: "#Button Reply#Membership Plans" }
  );
  assert.equal(cls.eventType, "BUTTON_CLICK");
  assert.equal(cls.sourceType, "button_click");
});

test("auth scrypt password verification and tenant ownership guards work offline", async () => {
  const hash = await hashPassword("StrongPass#2026");
  assert.equal(await verifyPassword("StrongPass#2026", hash), true);
  assert.equal(await verifyPassword("WrongPass", hash), false);

  const owned = assertGymOwnership({ id: "rec_1", gymId: "gym_a" }, "gym_a", "Lead");
  assert.equal(owned.id, "rec_1");
  assert.throws(
    () => assertGymOwnership({ id: "rec_1", gymId: "gym_b" }, "gym_a", "Lead"),
    /Cross-tenant access denied/
  );
});

test("questionnaire schema validation and conditional visibility rules evaluate cleanly", () => {
  const cfg = getInitialQuestionnaireConfig("Unit Test Gym");
  const valid = validateQuestionnaireConfig(cfg, true);
  assert.equal(valid.isValid, true);

  const ageQuestion = cfg.questions.find((q) => q.key === "age");
  assert(ageQuestion);
  assert.equal(validateAnswerForQuestion(ageQuestion, "25").isValid, true);
  assert.equal(validateAnswerForQuestion(ageQuestion, "5").isValid, false);
  assert.equal(isQuestionVisibleInPreview(ageQuestion, {}).isVisible, true);
});

test("WhatsApp crypto encryption, HMAC signature, log redaction, and mock sender transport work offline", async () => {
  const encKey = "0123456789abcdef0123456789abcdef";
  const token = "EAABsbCS1iHgBA_sample_token";
  const encrypted = encryptIntegrationToken(token, encKey);
  assert.notEqual(encrypted, token);
  assert.equal(decryptIntegrationToken(encrypted, encKey), token);

  const body = JSON.stringify({ object: "whatsapp_business_account" });
  const appSecret = "meta_unit_secret";
  const sig = "sha256=" + crypto.createHmac("sha256", appSecret).update(body).digest("hex");
  assert.equal(
    verifyMetaWebhookSignature({ rawBody: body, signatureHeader: sig, appSecret }).isValid,
    true
  );
  assert.equal(
    verifyMetaWebhookSignature({ rawBody: body, signatureHeader: "sha256=deadbeef", appSecret })
      .isValid,
    false
  );

  const sanitized = sanitizeLogContext({ gymId: "gym_1", apiToken: "secret_123" });
  assert.equal(sanitized?.gymId, "gym_1");
  assert.equal(sanitized?.apiToken, "[REDACTED]");

  const sendRes = await sendWhatsAppCloudApiMessage({
    phoneNumberId: "123456789",
    accessToken: "mock_token",
    payload: {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: "+919876501111",
      type: "text",
      text: { body: "Hello from unit test" },
    },
    mockSender: async () => ({
      messaging_product: "whatsapp",
      contacts: [{ input: "+919876501111", wa_id: "919876501111" }],
      messages: [{ id: "wamid.unit_test_001" }],
    }),
  });
  assert.equal(sendRes.success, true);
  assert.equal(sendRes.messageId, "wamid.unit_test_001");
});

async function main() {
  console.log(`[unit-tests] Running ${tests.length} offline unit test cases...`);
  let failed = 0;

  for (const tc of tests) {
    try {
      await tc.fn();
      console.log(`  ✓ ${tc.name}`);
    } catch (err) {
      failed++;
      console.error(`  ✗ ${tc.name}`);
      console.error(err);
    }
  }

  console.log(`\n[unit-tests] Summary: ${tests.length - failed}/${tests.length} passed.`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error("[unit-tests] Fatal error:", err);
  process.exit(1);
});
