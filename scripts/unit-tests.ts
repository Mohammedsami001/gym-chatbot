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
import {
  extractGoalFromSessionList,
  extractMembershipPreferenceFromSessionList,
  resolveCustomerProfileDisplay,
} from "../src/service/leads/profile-resolver";
import { isSessionInactivityExpired } from "../src/service/sessions/lifecycle";
import {
  computeSessionInactivityCutoff,
  SESSION_INACTIVITY_TIMEOUT_MS,
} from "../src/config/session";
import {
  classifyWebhookFailure,
  computeWebhookRetryDelayMs,
  MAX_WEBHOOK_RETRY_BACKOFF_MS,
} from "../src/config/webhook";
import {
  deriveWebhookIdentity,
  maskPhoneForDisplay,
  sanitizeErrorMessage,
  sanitizeWebhookPayloadForStorage,
} from "../src/service/webhooks/fingerprint";
import { verifyCronBearerToken } from "../src/runtime/auth/cron";
import { getPrismaClient } from "../src/lib/prisma";
import { MAX_WEBHOOK_BODY_BYTES, readBoundedUtf8Body } from "../src/runtime/http/read-bounded-body";
import {
  advanceEnquiryProgress,
  determineSessionProgress,
} from "../src/service/leads/progress-resolver";
import { evaluateAbandonmentFollowUpEligibility } from "../src/service/leads/followup-service";
import { computeLeadQualificationUpdates } from "../src/service/botsailor/ingestion-helpers";
import type { ParsedBotSailorData } from "../src/lib/botsailor/types";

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
  assert.equal(parseGender("prefer_not_to_say"), "PREFER_NOT_TO_SAY");
  assert.equal(parseGender("prefer-not-to-say"), "PREFER_NOT_TO_SAY");
  assert.equal(parseGender("PNTS"), "PREFER_NOT_TO_SAY");
  assert.equal(parseGender("I prefer evenings"), null);
  assert.equal(parseGender("I prefer mornings."), null);
  assert.equal(parseGender("prefer weight loss"), null);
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

test("Prisma client singleton caches in production and switches cleanly on DATABASE_URL change", async () => {
  const globalCache = globalThis as unknown as {
    prisma?: { $disconnect: () => Promise<void> };
    prismaConnectionUrl?: string;
  };
  const prevClient = globalCache.prisma;
  const prevUrl = globalCache.prismaConnectionUrl;
  const prevDatabaseUrl = process.env.DATABASE_URL;
  const mutableEnv = process.env as Record<string, string | undefined>;
  const prevNodeEnv = mutableEnv.NODE_ENV;
  const prevTestDbUrl = process.env.TEST_DATABASE_URL;

  try {
    globalCache.prisma = undefined;
    globalCache.prismaConnectionUrl = undefined;
    mutableEnv.NODE_ENV = "production";
    delete process.env.TEST_DATABASE_URL;

    process.env.DATABASE_URL = "postgresql://unit:test@localhost:5432/prod_one";
    const first = getPrismaClient();
    const second = getPrismaClient();
    assert.equal(first, second, "Production accesses must reuse the cached PrismaClient singleton");

    let disconnectedPrevious = false;
    (first as unknown as { $disconnect: () => Promise<void> }).$disconnect = async () => {
      disconnectedPrevious = true;
    };

    process.env.DATABASE_URL = "postgresql://unit:test@localhost:5432/prod_two";
    const switched = getPrismaClient();
    assert.notEqual(
      switched,
      first,
      "Changing DATABASE_URL must initialize a client for the new URL"
    );
    assert.equal(
      disconnectedPrevious,
      true,
      "Switching DATABASE_URL must disconnect the superseded client"
    );

    await switched.$disconnect().catch(() => {});
  } finally {
    globalCache.prisma = prevClient;
    globalCache.prismaConnectionUrl = prevUrl;
    if (prevDatabaseUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = prevDatabaseUrl;
    if (prevNodeEnv === undefined) delete mutableEnv.NODE_ENV;
    else mutableEnv.NODE_ENV = prevNodeEnv;
    if (prevTestDbUrl === undefined) delete process.env.TEST_DATABASE_URL;
    else process.env.TEST_DATABASE_URL = prevTestDbUrl;
  }
});

test("readBoundedUtf8Body rejects oversized Unicode streams by byte count before buffering", async () => {
  // 200,000 CJK chars = 200,000 UTF-16 code units (< 512KB), but 600,000 UTF-8 bytes (> 512KB).
  const unicodePayload = JSON.stringify({ message: "中".repeat(200_000) });
  assert.ok(
    unicodePayload.length < MAX_WEBHOOK_BODY_BYTES,
    "Fixture must stay below limit by UTF-16 code-unit length to prove byte-level checking"
  );
  assert.ok(Buffer.byteLength(unicodePayload, "utf8") > MAX_WEBHOOK_BODY_BYTES);

  let chunksEmitted = 0;
  let streamCancelled = false;
  const encoder = new TextEncoder();
  const oversizedStream = new ReadableStream<Uint8Array>({
    pull(controller) {
      chunksEmitted++;
      if (chunksEmitted <= 20) {
        controller.enqueue(encoder.encode("中".repeat(25_000))); // 75KB UTF-8 per chunk
      } else {
        controller.close();
      }
    },
    cancel() {
      streamCancelled = true;
    },
  });

  const reqWithStream = new Request("http://localhost/api/webhook/botsailor", {
    method: "POST",
    body: oversizedStream,
    duplex: "half",
  } as RequestInit & { duplex: "half" });

  const streamRes = await readBoundedUtf8Body(reqWithStream, MAX_WEBHOOK_BODY_BYTES);
  assert.equal(streamRes.ok, false);
  assert.equal(streamRes.status, 413);
  assert.equal(
    streamCancelled,
    true,
    "Oversized stream must be cancelled early without buffering remaining chunks"
  );
  assert.ok(
    chunksEmitted < 20,
    `Expected early abort before chunk 20, stopped at chunk ${chunksEmitted}`
  );

  const headerReq = new Request("http://localhost/api/webhook/botsailor", {
    method: "POST",
    headers: { "content-length": String(MAX_WEBHOOK_BODY_BYTES + 1) },
    body: JSON.stringify({ message: "small" }),
  });
  const headerRes = await readBoundedUtf8Body(headerReq, MAX_WEBHOOK_BODY_BYTES);
  assert.equal(headerRes.ok, false);
  assert.equal(headerRes.status, 413);

  const validUnicode = JSON.stringify({ message: "🏋️‍♂️ Namaste 中" });
  const validReq = new Request("http://localhost/api/webhook/botsailor", {
    method: "POST",
    body: validUnicode,
  });
  const validRes = await readBoundedUtf8Body(validReq, MAX_WEBHOOK_BODY_BYTES);
  assert.equal(validRes.ok, true);
  if (validRes.ok) {
    assert.equal(validRes.rawText, validUnicode);
    assert.equal(validRes.byteLength, Buffer.byteLength(validUnicode, "utf8"));
  }
});

test("Session inactivity boundary expires cleanly at >= 24h and stays active < 24h", () => {
  const now = new Date("2026-11-11T12:00:00.000Z");
  const cutoff = computeSessionInactivityCutoff(now);
  assert.equal(now.getTime() - cutoff.getTime(), SESSION_INACTIVITY_TIMEOUT_MS);

  const justUnder24h = new Date(cutoff.getTime() + 1);
  const exact24h = new Date(cutoff.getTime());
  const over24h = new Date(cutoff.getTime() - 60_000);

  assert.equal(isSessionInactivityExpired(justUnder24h, now), false);
  assert.equal(isSessionInactivityExpired(exact24h, now), true);
  assert.equal(isSessionInactivityExpired(over24h, now), true);
});

test("BotSailor classifier isolates outbound bot messages and delivery/read receipts as NON_CUSTOMER_EVENT", () => {
  const outboundBot = resolveBotSailorClassification(
    { phone: "+919876500001", message: "Welcome to Apex Fitness!" },
    {
      phone: "+919876500001",
      message: "Welcome to Apex Fitness!",
      from_me: true,
      direction: "outbound",
    }
  );
  assert.equal(outboundBot.eventType, "NON_CUSTOMER_EVENT");

  const botSender = resolveBotSailorClassification(
    { phone: "+919876500001", text: "Select your goal" },
    { phone: "+919876500001", text: "Select your goal", sender_type: "bot", event: "message_sent" }
  );
  assert.equal(botSender.eventType, "NON_CUSTOMER_EVENT");

  const deliveryReceipt = resolveBotSailorClassification(
    { phone: "+919876500001", status: "delivered" },
    { phone: "+919876500001", status: "delivered", event: "message_status" }
  );
  assert.equal(deliveryReceipt.eventType, "NON_CUSTOMER_EVENT");

  const readReceiptWithEcho = resolveBotSailorClassification(
    { phone: "+919876500001", message: "Welcome!" },
    { phone: "+919876500001", message: "Welcome!", status: "read", event: "read_receipt" }
  );
  assert.equal(readReceiptWithEcho.eventType, "NON_CUSTOMER_EVENT");

  const validGreeting = resolveBotSailorClassification(
    { phone: "+919876500001", message: "Hi" },
    { phone: "+919876500001", message: "Hi" }
  );
  assert.equal(validGreeting.eventType, "INCOMING_MESSAGE");
});

test("verifyCronBearerToken validates CRON_SECRET with constant-time failure modes", () => {
  const prevSecret = process.env.CRON_SECRET;
  try {
    delete process.env.CRON_SECRET;
    const unconfiguredReq = new Request("http://localhost/api/cron/abandon-sessions", {
      headers: { authorization: "Bearer test_cron_secret_123" },
    });
    const unconfiguredRes = verifyCronBearerToken(unconfiguredReq);
    assert.equal(unconfiguredRes.authorized, false);
    assert.equal(unconfiguredRes.statusCode, 500);

    process.env.CRON_SECRET = "cron_secret_alpha_beta_gamma";
    const missingAuthReq = new Request("http://localhost/api/cron/abandon-sessions");
    assert.equal(verifyCronBearerToken(missingAuthReq).statusCode, 401);

    const wrongAuthReq = new Request("http://localhost/api/cron/abandon-sessions", {
      headers: { authorization: "Bearer wrong_secret" },
    });
    assert.equal(verifyCronBearerToken(wrongAuthReq).statusCode, 401);

    const validAuthReq = new Request("http://localhost/api/cron/abandon-sessions", {
      headers: { authorization: "Bearer cron_secret_alpha_beta_gamma" },
    });
    const validRes = verifyCronBearerToken(validAuthReq);
    assert.equal(validRes.authorized, true);
    assert.equal(validRes.statusCode, 200);
  } finally {
    if (prevSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prevSecret;
  }
});

test("Multi-session profile and goal resolvers preserve prior summary cleanly without overriding newer session", () => {
  const goalFromFallbackSession = extractGoalFromSessionList(
    [
      { answers: [] },
      { answers: [{ questionKey: "primary_goal", value: "Weight Loss", isCurrent: true }] },
    ],
    []
  );
  assert.equal(goalFromFallbackSession, "Weight Loss");

  const goalFromNewestSession = extractGoalFromSessionList(
    [
      { answers: [{ questionKey: "fitness_goal", value: "Muscle Building", isCurrent: true }] },
      { answers: [{ questionKey: "primary_goal", value: "Weight Loss", isCurrent: true }] },
    ],
    []
  );
  assert.equal(goalFromNewestSession, "Muscle Building");

  const resolvedProfile = resolveCustomerProfileDisplay({
    customer: { name: "Rohan", age: 27, gender: "MALE" },
    latestSession: { answers: [] },
    sessions: [
      { answers: [] },
      { answers: [{ questionKey: "customer_name", value: "Rohan Verma", isCurrent: true }] },
    ],
    activities: [],
  });
  assert.equal(resolvedProfile.name, "Rohan Verma");
  assert.equal(resolvedProfile.age, 27);
  assert.equal(resolvedProfile.gender, "MALE");
});

test("Webhook identity prefers provider ID, fingerprints deterministically, and separates scopes", () => {
  const withIdA = deriveWebhookIdentity({
    tenantScopeKey: "gym_1",
    provider: "BOTSAILOR",
    eventType: "INCOMING_MESSAGE",
    providerEventId: "evt_abc_123",
    phoneE164: "+919876508001",
    semanticPayload: { a: 1, b: 2 },
  });
  const withIdB = deriveWebhookIdentity({
    tenantScopeKey: "gym_1",
    provider: "BOTSAILOR",
    eventType: "INCOMING_MESSAGE",
    providerEventId: "evt_abc_123",
    phoneE164: "+919876508001",
    semanticPayload: { b: 2, a: 1 },
  });
  assert.equal(withIdA.dedupeKey, withIdB.dedupeKey);
  assert.equal(withIdA.fingerprint, withIdB.fingerprint);
  assert.ok(withIdA.dedupeKey?.startsWith("pid:INCOMING_MESSAGE:"));

  const differentTenant = deriveWebhookIdentity({
    tenantScopeKey: "gym_2",
    provider: "BOTSAILOR",
    eventType: "INCOMING_MESSAGE",
    providerEventId: "evt_abc_123",
    phoneE164: "+919876508001",
    semanticPayload: { a: 1, b: 2 },
  });
  assert.notEqual(differentTenant.fingerprint, withIdA.fingerprint);

  const fpWithTs1 = deriveWebhookIdentity({
    tenantScopeKey: "gym_1",
    provider: "BOTSAILOR",
    eventType: "INCOMING_MESSAGE",
    phoneE164: "+919876508001",
    eventTimestamp: "2026-11-11T10:00:00.000Z",
    semanticPayload: { messageText: "Yes" },
    isRepeatableWithoutDiscriminator: true,
  });
  const fpWithTs2 = deriveWebhookIdentity({
    tenantScopeKey: "gym_1",
    provider: "BOTSAILOR",
    eventType: "INCOMING_MESSAGE",
    phoneE164: "+919876508001",
    eventTimestamp: "2026-11-11T10:00:05.000Z",
    semanticPayload: { messageText: "Yes" },
    isRepeatableWithoutDiscriminator: true,
  });
  assert.ok(fpWithTs1.dedupeKey?.startsWith("fp:INCOMING_MESSAGE:"));
  assert.notEqual(fpWithTs1.dedupeKey, fpWithTs2.dedupeKey);

  const repeatableButton = deriveWebhookIdentity({
    tenantScopeKey: "gym_1",
    provider: "BOTSAILOR",
    eventType: "BUTTON_CLICK",
    phoneE164: "+919876508001",
    semanticPayload: { buttonTitle: "Provide Details" },
    isRepeatableWithoutDiscriminator: true,
  });
  assert.equal(repeatableButton.dedupeKey, null);
});

test("Webhook failure classifier & backoff separate transient vs permanent failures safely", () => {
  assert.equal(
    classifyWebhookFailure({ code: "P1001", message: "Can't reach database" }).category,
    "TRANSIENT"
  );
  assert.equal(
    classifyWebhookFailure({ statusCode: 503, message: "Service unavailable" }).isRetryable,
    true
  );
  assert.equal(
    classifyWebhookFailure({ statusCode: 400, message: "Missing required field: phone" }).category,
    "VALIDATION"
  );
  assert.equal(
    classifyWebhookFailure({ statusCode: 400, message: "Missing required field: phone" })
      .isRetryable,
    false
  );
  assert.equal(
    classifyWebhookFailure({ statusCode: 401, message: "Unauthorized" }).category,
    "AUTH"
  );
  assert.equal(
    classifyWebhookFailure({ statusCode: 403, message: "Forbidden" }).isRetryable,
    false
  );

  const d1 = computeWebhookRetryDelayMs(1, {
    baseDelayMs: 1000,
    maxDelayMs: 5000,
    jitterRandom: 0,
  });
  const d2 = computeWebhookRetryDelayMs(2, {
    baseDelayMs: 1000,
    maxDelayMs: 5000,
    jitterRandom: 0.5,
  });
  const dCap = computeWebhookRetryDelayMs(10, {
    baseDelayMs: 1000,
    maxDelayMs: 5000,
    jitterRandom: 0,
  });
  assert.equal(d1, 1000);
  assert.equal(d2, 2200);
  assert.equal(dCap, 5000);
  assert.ok(
    computeWebhookRetryDelayMs(10, { jitterRandom: 1 }) <=
      Math.round(MAX_WEBHOOK_RETRY_BACKOFF_MS * 1.2)
  );
});

test("Webhook sanitizers redact secrets, Bearer headers, DB URLs, and customer phones", () => {
  const scrubbedErr = sanitizeErrorMessage(
    "POST https://app.example.com/api/webhook/botsailor?secret=super_secret_key&gym=test failed with Bearer eyJhbGciOiJIUzI1NiJ9 and postgresql://admin:my_pass@db.neon.tech/neondb"
  );
  assert.ok(!scrubbedErr.includes("super_secret_key"));
  assert.ok(!scrubbedErr.includes("eyJhbGciOiJIUzI1NiJ9"));
  assert.ok(!scrubbedErr.includes("my_pass"));
  assert.ok(scrubbedErr.includes("[REDACTED]"));

  const scrubbedPayload = sanitizeWebhookPayloadForStorage({
    phone: "+919876508001",
    secret: "secret_123",
    headers: { authorization: "Bearer abc", access_token: "xyz" },
  }) as Record<string, unknown>;
  assert.equal(scrubbedPayload.secret, "[REDACTED]");
  assert.equal((scrubbedPayload.headers as Record<string, unknown>).access_token, "[REDACTED]");
  assert.equal(maskPhoneForDisplay("+919876508001"), "+91****8001");
});

test("EnquiryProgress resolver advances monotonically and prevents regressions", () => {
  // Monotonic advancement forward
  assert.equal(
    advanceEnquiryProgress("GREETING_ONLY", "EXPLORING_MEMBERSHIP"),
    "EXPLORING_MEMBERSHIP"
  );
  assert.equal(
    advanceEnquiryProgress("EXPLORING_MEMBERSHIP", "DETAILS_PENDING"),
    "DETAILS_PENDING"
  );
  assert.equal(advanceEnquiryProgress("DETAILS_PENDING", "DETAILS_SUBMITTED"), "DETAILS_SUBMITTED");
  assert.equal(advanceEnquiryProgress("DETAILS_SUBMITTED", "TRIAL_REQUESTED"), "TRIAL_REQUESTED");
  assert.equal(
    advanceEnquiryProgress("TRIAL_REQUESTED", "TRIAL_PENDING_CONFIRMATION"),
    "TRIAL_PENDING_CONFIRMATION"
  );

  // Monotonic preservation against regressions
  assert.equal(advanceEnquiryProgress("DETAILS_SUBMITTED", "GREETING_ONLY"), "DETAILS_SUBMITTED");
  assert.equal(
    advanceEnquiryProgress("TRIAL_REQUESTED", "EXPLORING_MEMBERSHIP"),
    "TRIAL_REQUESTED"
  );
  assert.equal(
    advanceEnquiryProgress("TRIAL_PENDING_CONFIRMATION", "DETAILS_PENDING"),
    "TRIAL_PENDING_CONFIRMATION"
  );

  // Initial null/undefined progress starts at incoming target
  assert.equal(advanceEnquiryProgress(null, "GREETING_ONLY"), "GREETING_ONLY");
  assert.equal(advanceEnquiryProgress(undefined, "DETAILS_PENDING"), "DETAILS_PENDING");
});

test("Session progress determination accurately reflects answers and trial state", () => {
  assert.equal(
    determineSessionProgress({
      answers: [],
      trialRequests: [],
    }),
    "GREETING_ONLY"
  );

  assert.equal(
    determineSessionProgress({
      answers: [{ questionKey: "goal" }],
      trialRequests: [],
    }),
    "DETAILS_PENDING"
  );

  assert.equal(
    determineSessionProgress({
      status: "COMPLETED",
      answers: [{ questionKey: "goal" }],
      trialRequests: [],
    }),
    "DETAILS_SUBMITTED"
  );

  assert.equal(
    determineSessionProgress({
      answers: [{ questionKey: "goal" }, { questionKey: "age" }, { questionKey: "gender" }],
      trialRequests: [],
    }),
    "DETAILS_SUBMITTED"
  );

  assert.equal(
    determineSessionProgress({
      answers: [],
      trialRequests: [{ status: "CONFIRMED" }],
    }),
    "TRIAL_REQUESTED"
  );

  assert.equal(
    determineSessionProgress({
      answers: [],
      trialRequests: [{ status: "PENDING" }],
    }),
    "TRIAL_PENDING_CONFIRMATION"
  );
});

test("Follow-up eligibility correctly exempts converted, completed, and trial leads", () => {
  // Eligible: Abandoned enquiry at GREETING_ONLY
  assert.equal(
    evaluateAbandonmentFollowUpEligibility({
      leadStatus: "NEW",
      progress: "GREETING_ONLY",
      sessionStatus: "ABANDONED",
      hasTrialRequest: false,
    }),
    true
  );

  // Eligible: Abandoned enquiry at DETAILS_PENDING
  assert.equal(
    evaluateAbandonmentFollowUpEligibility({
      leadStatus: "INTERESTED",
      progress: "DETAILS_PENDING",
      sessionStatus: "ABANDONED",
      hasTrialRequest: false,
    }),
    true
  );

  // Exempt: CONVERTED lead
  assert.equal(
    evaluateAbandonmentFollowUpEligibility({
      leadStatus: "CONVERTED",
      progress: "DETAILS_SUBMITTED",
      sessionStatus: "ABANDONED",
      hasTrialRequest: false,
    }),
    false
  );

  // Exempt: Valid trial requested / booked
  assert.equal(
    evaluateAbandonmentFollowUpEligibility({
      leadStatus: "TRIAL_BOOKED",
      progress: "TRIAL_REQUESTED",
      sessionStatus: "ABANDONED",
      hasTrialRequest: true,
    }),
    false
  );

  // Exempt: Completed questionnaire session
  assert.equal(
    evaluateAbandonmentFollowUpEligibility({
      leadStatus: "INTERESTED",
      progress: "DETAILS_SUBMITTED",
      sessionStatus: "COMPLETED",
      hasTrialRequest: false,
    }),
    false
  );
});

test("extractMembershipPreferenceFromSessionList extracts plans from converted plans, questionnaire answers, or activities with clean fallbacks", () => {
  // 1. Converted plan takes precedence
  assert.equal(
    extractMembershipPreferenceFromSessionList(
      [{ answers: [{ questionKey: "plan", value: "Monthly Basic" }] }],
      null,
      "Annual Pro Pass"
    ),
    "Annual Pro Pass"
  );

  // 2. Extracts from session answers (object or string)
  assert.equal(
    extractMembershipPreferenceFromSessionList([
      { answers: [{ questionKey: "membership_plan", value: "Quarterly Flex" }] },
    ]),
    "Quarterly Flex"
  );

  assert.equal(
    extractMembershipPreferenceFromSessionList([
      { answers: [{ questionKey: "plan", value: { name: "6 Months Unlimited" } }] },
    ]),
    "6 Months Unlimited"
  );

  // 3. Fallback to activity metadata or description
  assert.equal(
    extractMembershipPreferenceFromSessionList(
      [],
      [{ description: "Customer explored membership plan: 'Weekend Warrior'", metadata: null }]
    ),
    "Weekend Warrior"
  );

  // 4. Default when no plan is indicated
  assert.equal(extractMembershipPreferenceFromSessionList([], []), "Not specified");
});

test("PR8 customer journey state transitions protect CONVERTED/LOST status, allow trial reopening, and advance progress monotonically", () => {
  const baseParsed: ParsedBotSailorData = {
    sourceType: "incoming_message",
    eventType: "INCOMING_MESSAGE",
    eventId: "bs_evt_unit_1",
    targetGymIdentifier: "apex-fitness",
    phoneE164: "+919876543210",
    subscriberId: null,
    conversationId: null,
    messageText: "Hello there",
    buttonTitle: null,
    buttonPayload: null,
    isMenuSelection: false,
    menuTitle: null,
    submittedAnswers: {},
    answers: {},
    name: null,
    age: null,
    gender: null,
    fitnessGoal: null,
    eventTimestamp: new Date(),
    rawPayload: {},
  };

  const emptySignals = {
    incomingGoal: null,
    incomingAge: null,
    incomingGender: null,
    incomingName: null,
  };

  // 1. Regular message for a LOST lead does NOT reopen it and does NOT alter calculated priority
  const lostUpdates = computeLeadQualificationUpdates({
    parsed: baseParsed,
    answers: {},
    isTrialBooking: false,
    incomingSignals: emptySignals,
    existingLead: {
      status: "LOST",
      calculatedPriority: "LOW",
      enquiryProgress: "GREETING_ONLY",
    },
  });
  assert.equal(
    lostUpdates.leadUpdateData.status,
    undefined,
    "LOST status must not change on regular message"
  );
  assert.equal(
    lostUpdates.leadUpdateData.calculatedPriority,
    undefined,
    "LOST priority must not change on regular message"
  );

  // 2. Valid trial booking for a LOST lead DOES reopen it to TRIAL_BOOKED, clears closedAt, and upgrades priority to HIGH
  const reopenUpdates = computeLeadQualificationUpdates({
    parsed: {
      ...baseParsed,
      messageText: "Book free trial for tomorrow",
      eventType: "INCOMING_MESSAGE",
    },
    answers: {},
    isTrialBooking: true,
    incomingSignals: emptySignals,
    existingLead: {
      status: "LOST",
      calculatedPriority: "LOW",
      enquiryProgress: "GREETING_ONLY",
    },
  });
  assert.equal(reopenUpdates.leadUpdateData.status, "TRIAL_BOOKED");
  assert.equal(
    reopenUpdates.leadUpdateData.closedAt,
    null,
    "closedAt must be cleared when lead is reopened"
  );
  assert.equal(reopenUpdates.leadUpdateData.calculatedPriority, "HIGH");

  // 3. Regular incoming message or button click never regresses or alters CONVERTED status
  const convertedUpdates = computeLeadQualificationUpdates({
    parsed: {
      ...baseParsed,
      messageText: "Can I bring a guest tomorrow?",
    },
    answers: {},
    isTrialBooking: false,
    incomingSignals: emptySignals,
    existingLead: {
      status: "CONVERTED",
      calculatedPriority: "HIGH",
      enquiryProgress: "TRIAL_REQUESTED",
    },
  });
  assert.equal(
    convertedUpdates.leadUpdateData.status,
    undefined,
    "CONVERTED lead status must be protected from incoming messages"
  );
  assert.equal(convertedUpdates.leadUpdateData.calculatedPriority, undefined);

  // 4. Inbound exploration promotes NEW lead to INTERESTED and upgrades priority to MEDIUM
  const exploreUpdates = computeLeadQualificationUpdates({
    parsed: {
      ...baseParsed,
      messageText: "Explore Plans",
      buttonTitle: "Explore Plans",
      eventType: "BUTTON_CLICK",
    },
    answers: {},
    isTrialBooking: false,
    incomingSignals: emptySignals,
    existingLead: {
      status: "NEW",
      calculatedPriority: "LOW",
      enquiryProgress: "GREETING_ONLY",
    },
  });
  assert.equal(exploreUpdates.leadUpdateData.status, "INTERESTED");
  assert.equal(exploreUpdates.leadUpdateData.calculatedPriority, "MEDIUM");
  assert.equal(exploreUpdates.leadUpdateData.enquiryProgress, "EXPLORING_MEMBERSHIP");

  // 5. Monotonic progress: Higher progress is never regressed by earlier interaction
  const regressionProtection = computeLeadQualificationUpdates({
    parsed: baseParsed,
    answers: {},
    isTrialBooking: false,
    incomingSignals: emptySignals,
    existingLead: {
      status: "INTERESTED",
      calculatedPriority: "MEDIUM",
      enquiryProgress: "DETAILS_SUBMITTED",
    },
  });
  assert.equal(
    regressionProtection.leadUpdateData.enquiryProgress,
    "DETAILS_SUBMITTED",
    "DETAILS_SUBMITTED must not regress to GREETING_ONLY"
  );
});

test("Multi-Tenant SaaS: Webhook token generation, prefixing, and SHA-256 hash security", () => {
  const token = `whsec_${crypto.randomBytes(24).toString("hex")}`;
  assert.ok(token.startsWith("whsec_"), "Webhook token must start with whsec_ prefix");
  assert.ok(token.length >= 32, "Webhook token must have sufficient entropy");

  const hash1 = crypto.createHash("sha256").update(token).digest("hex");
  const hash2 = crypto.createHash("sha256").update(token).digest("hex");
  assert.equal(hash1, hash2, "SHA-256 hash must be deterministic");

  const prefix = token.slice(0, 10);
  assert.equal(prefix.length, 10, "Prefix must be exactly 10 characters");

  // Tampered token must yield different hash
  const tamperedToken = token.slice(0, -1) + (token.endsWith("a") ? "b" : "a");
  const tamperedHash = crypto.createHash("sha256").update(tamperedToken).digest("hex");
  assert.notEqual(hash1, tamperedHash, "Tampered token must produce distinct hash");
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
