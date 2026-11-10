import "dotenv/config";
import assert from "node:assert/strict";
import { ensureSafeTestDatabase } from "./test-db-safety";

ensureSafeTestDatabase();

import { prisma } from "../src/lib/prisma";
import { getGymBySlug } from "../src/lib/gym-data";
import {
  ensureDraftExistsForGym,
  getDraftQuestionnaireVersion,
  getPublishedQuestionnaireVersion,
  listQuestionnaireVersionsForGym,
  saveDraftQuestionnaireInDb,
  publishQuestionnaireInDb,
  resetDraftToPublishedInDb,
  validateQuestionnaireConfig,
  validateAnswerForQuestion,
  isQuestionVisibleInPreview,
  type QuestionnaireConfig,
} from "../src/lib/chatbot-config";

async function main() {
  console.log("Starting Chatbot Setup & Questionnaire Configuration test suite...\n");

  // 1. Resolve gyms
  const apex = await getGymBySlug("apex-fitness");
  const pulse = await getGymBySlug("pulse-gym");
  assert.ok(apex, "Apex Fitness must exist in the database.");
  assert.ok(pulse, "Pulse Gym must exist in the database.");

  // Clean up residual test versions & events from any previous interrupted test runs
  async function resetGymVersions(gymId: string) {
    await prisma.enquirySession.deleteMany({ where: { gymId } });
    await prisma.activityEvent.deleteMany({
      where: {
        gymId,
        type: "QUESTIONNAIRE_PUBLISHED",
      },
    });
    await prisma.questionnaireVersion.deleteMany({ where: { gymId } });
  }

  try {
    await resetGymVersions(apex.id);
    await resetGymVersions(pulse.id);

    // =========================================================================
    // SECTION 1: Initialization & Default Template Verification
    // =========================================================================
    console.log("--- Section 1: Initialization & Default Template Verification ---");

    const initResult = await ensureDraftExistsForGym(apex.id, apex.name);
    assert.ok(initResult.draft, "Initial draft must be created or resolved.");
    assert.equal(initResult.draft.gymId, apex.id, "Draft must be scoped to Apex Fitness.");
    assert.equal(initResult.draft.status, "DRAFT", "Initial status must be DRAFT.");

    const config = initResult.draft.config;
    assert.ok(config.settings.welcomeMessage.includes("Apex Fitness"), "Welcome message should mention Apex Fitness.");
    assert.ok(config.questions.length >= 10, "Template must include at least 10 core questions.");

    // Verify key fields
    const nameQ = config.questions.find((q) => q.key === "customer_name");
    assert.ok(nameQ && nameQ.isRequired && nameQ.type === "text", "customer_name must be a required text question.");

    const goalQ = config.questions.find((q) => q.key === "primary_goal");
    assert.ok(goalQ && goalQ.isRequired && goalQ.type === "single_choice", "primary_goal must be a required single choice question.");

    const trialDateTimeQ = config.questions.find((q) => q.key === "trial_preferred_datetime");
    assert.ok(
      trialDateTimeQ &&
      trialDateTimeQ.conditionalRule &&
      trialDateTimeQ.conditionalRule.dependsOnQuestionKey === "trial_interest",
      "trial_preferred_datetime must conditionally depend on trial_interest."
    );
    console.log("✓ Default template and questions verified successfully.");

    // =========================================================================
    // SECTION 2: Validation Engine & Guardrails
    // =========================================================================
    console.log("\n--- Section 2: Validation Engine & Guardrails ---");

    // 2.1 Essential question missing check for publishing
    const configWithoutName: QuestionnaireConfig = {
      ...config,
      questions: config.questions.filter((q) => q.key !== "customer_name"),
    };
    const pubValMissingName = validateQuestionnaireConfig(configWithoutName, true);
    assert.equal(pubValMissingName.isValid, false, "Publishing without customer_name must fail.");
    assert.ok(
      pubValMissingName.errors.some((e) => e.includes("Essential question \"customer_name\" is missing")),
      "Validation error must cite missing essential question customer_name."
    );

    // 2.2 Disabled essential question check for publishing
    const configWithDisabledGoal: QuestionnaireConfig = {
      ...config,
      questions: config.questions.map((q) =>
        q.key === "primary_goal" ? { ...q, isEnabled: false } : q
      ),
    };
    const pubValDisabledGoal = validateQuestionnaireConfig(configWithDisabledGoal, true);
    assert.equal(pubValDisabledGoal.isValid, false, "Publishing with disabled primary_goal must fail.");
    assert.ok(
      pubValDisabledGoal.errors.some((e) => e.includes("Essential question \"primary_goal\" is disabled")),
      "Validation error must cite disabled essential question primary_goal."
    );

    // 2.3 Choice question without options
    const configEmptyChoice: QuestionnaireConfig = {
      ...config,
      questions: [
        ...config.questions,
        {
          key: "empty_choice_q",
          text: "What is your preference?",
          type: "single_choice",
          isRequired: false,
          isEnabled: true,
          order: 99,
          options: [],
        },
      ],
    };
    const pubValEmptyChoice = validateQuestionnaireConfig(configEmptyChoice, false);
    assert.equal(pubValEmptyChoice.isValid, false, "Choice question without options must fail validation.");
    assert.ok(
      pubValEmptyChoice.errors.some((e) => e.includes("must have at least one answer option")),
      "Validation error must require options for choice questions."
    );

    // 2.4 Invalid number constraints (min > max)
    const configBadNumber: QuestionnaireConfig = {
      ...config,
      questions: [
        ...config.questions,
        {
          key: "bad_number_q",
          text: "Enter a number",
          type: "number",
          isRequired: false,
          isEnabled: true,
          order: 99,
          constraints: { minValue: 100, maxValue: 50 },
        },
      ],
    };
    const pubValBadNumber = validateQuestionnaireConfig(configBadNumber, false);
    assert.equal(pubValBadNumber.isValid, false, "Number question with min > max must fail validation.");

    // 2.5 Conditional rule referencing non-existent question
    const configNonExistentDep: QuestionnaireConfig = {
      ...config,
      questions: [
        ...config.questions,
        {
          key: "orphan_conditional",
          text: "Follow up prompt",
          type: "text",
          isRequired: false,
          isEnabled: true,
          order: 99,
          conditionalRule: {
            dependsOnQuestionKey: "non_existent_q",
            operator: "equals",
            value: "some_val",
          },
        },
      ],
    };
    const pubValNonExistent = validateQuestionnaireConfig(configNonExistentDep, false);
    assert.equal(pubValNonExistent.isValid, false, "Rule referencing non-existent question must fail.");
    assert.ok(
      pubValNonExistent.errors.some((e) => e.includes("references non-existent question")),
      "Error must state that question references non-existent parent."
    );

    // 2.6 Conditional rule referencing non-existent option ID
    const configBadOptionDep: QuestionnaireConfig = {
      ...config,
      questions: [
        ...config.questions,
        {
          key: "bad_option_conditional",
          text: "Follow up prompt",
          type: "text",
          isRequired: false,
          isEnabled: true,
          order: 99,
          conditionalRule: {
            dependsOnQuestionKey: "primary_goal",
            operator: "equals",
            value: "invalid_goal_option_id",
          },
        },
      ],
    };
    const pubValBadOpt = validateQuestionnaireConfig(configBadOptionDep, false);
    assert.equal(pubValBadOpt.isValid, false, "Rule referencing unknown option ID must fail.");
    assert.ok(
      pubValBadOpt.errors.some((e) => e.includes("unknown option \"invalid_goal_option_id\"")),
      "Error must report unknown option ID."
    );

    // 2.7 Circular dependency / backwards reference prevention
    // If question at order 3 tries to depend on question at order 5
    const configBackwardsDep: QuestionnaireConfig = {
      ...config,
      questions: config.questions.map((q) => {
        if (q.key === "gender") {
          // gender is order 3, try to make it depend on primary_goal which is order 4
          return {
            ...q,
            conditionalRule: {
              dependsOnQuestionKey: "primary_goal",
              operator: "equals" as const,
              value: "weight_loss",
            },
          };
        }
        return q;
      }),
    };
    const pubValBackwards = validateQuestionnaireConfig(configBackwardsDep, false);
    assert.equal(pubValBackwards.isValid, false, "Backwards or circular dependency must fail validation.");
    assert.ok(
      pubValBackwards.errors.some((e) => e.includes("does not precede it")),
      "Error must explain that dependencies can only reference earlier questions."
    );

    console.log("✓ Validation engine and guardrails verified successfully.");

    // =========================================================================
    // SECTION 3: In-Memory Preview Simulator (Zero DB Writes)
    // =========================================================================
    console.log("\n--- Section 3: In-Memory Preview Simulator ---");

    const countsBefore = {
      customers: await prisma.customer.count(),
      leads: await prisma.lead.count(),
      sessions: await prisma.enquirySession.count(),
      activities: await prisma.activityEvent.count(),
    };

    // Simulate answering primary_goal as "general_fitness"
    const goalFollowupQ = config.questions.find((q) => q.key === "goal_followup")!;
    const preview1 = isQuestionVisibleInPreview(goalFollowupQ, {
      primary_goal: "general_fitness",
    });
    assert.equal(
      preview1.isVisible,
      false,
      "goal_followup should be hidden when primary_goal is general_fitness."
    );

    // Simulate answering primary_goal as "build_muscle"
    const preview2 = isQuestionVisibleInPreview(goalFollowupQ, {
      primary_goal: "build_muscle",
    });
    assert.equal(
      preview2.isVisible,
      true,
      "goal_followup should be visible when primary_goal is build_muscle."
    );

    // Test answer validation helper in simulator
    const valGoodAge = validateAnswerForQuestion(
      config.questions.find((q) => q.key === "age")!,
      "25"
    );
    assert.equal(valGoodAge.isValid, true, "Age 25 must be valid.");

    const valTooYoung = validateAnswerForQuestion(
      config.questions.find((q) => q.key === "age")!,
      "10"
    );
    assert.equal(valTooYoung.isValid, false, "Age 10 must fail min constraint 14.");

    const countsAfter = {
      customers: await prisma.customer.count(),
      leads: await prisma.lead.count(),
      sessions: await prisma.enquirySession.count(),
      activities: await prisma.activityEvent.count(),
    };

    assert.deepEqual(
      countsBefore,
      countsAfter,
      "Interactive preview simulation must NOT create any records in the database."
    );
    console.log("✓ In-memory preview simulator verified (0 DB writes confirmed).");

    // =========================================================================
    // SECTION 4: Draft Persistence & Publishing Lifecycle
    // =========================================================================
    console.log("\n--- Section 4: Draft Persistence & Publishing Lifecycle ---");

    // 4.1 Edit draft
    const editedConfig: QuestionnaireConfig = {
      ...config,
      settings: {
        ...config.settings,
        welcomeMessage: "Welcome to Apex Fitness! Updated Custom Welcome for Tests.",
      },
    };

    const saveResult = await saveDraftQuestionnaireInDb({
      gymId: apex.id,
      config: editedConfig,
    });
    assert.equal(saveResult.success, true, "Saving valid draft must succeed.");

    // Verify draft was persisted
    const fetchedDraft = await getDraftQuestionnaireVersion(apex.id);
    assert.ok(fetchedDraft, "Draft must exist.");
    assert.equal(
      fetchedDraft.config.settings.welcomeMessage,
      "Welcome to Apex Fitness! Updated Custom Welcome for Tests.",
      "Draft changes must be persisted in database."
    );

    // 4.2 Publish Version
    const publishResult = await publishQuestionnaireInDb({
      gymId: apex.id,
    });
    assert.equal(publishResult.success, true, "Publishing valid questionnaire must succeed.");
    assert.ok(publishResult.published, "Published version record must be returned.");
    assert.equal(publishResult.published.status, "PUBLISHED", "Status must be PUBLISHED.");
    assert.ok(publishResult.published.publishedAt, "publishedAt timestamp must be set.");

    const publishedV1 = publishResult.published;
    console.log(`✓ Published Version ${publishedV1.version} successfully.`);

    // 4.3 Immutability Test: Modifying draft must NOT change published version
    const postPublishDraft = await getDraftQuestionnaireVersion(apex.id);
    assert.ok(postPublishDraft, "New draft should have been spawned after publish.");
    assert.equal(postPublishDraft.status, "DRAFT", "New working record must be DRAFT.");
    assert.equal(postPublishDraft.version, publishedV1.version + 1, "New draft version number must be incremented.");

    // Update the new draft
    const modifiedDraftConfig: QuestionnaireConfig = {
      ...postPublishDraft.config,
      settings: {
        ...postPublishDraft.config.settings,
        welcomeMessage: "This is a radical change in the draft.",
      },
    };
    await saveDraftQuestionnaireInDb({
      gymId: apex.id,
      config: modifiedDraftConfig,
    });

    // Test reset draft to published
    const resetResult = await resetDraftToPublishedInDb({ gymId: apex.id });
    assert.equal(resetResult.success, true, "Resetting draft to published must succeed.");
    assert.equal(
      resetResult.draft?.config.settings.welcomeMessage,
      "Welcome to Apex Fitness! Updated Custom Welcome for Tests.",
      "Reset draft must revert back to published config."
    );

    // Re-apply change for v2 publish
    await saveDraftQuestionnaireInDb({
      gymId: apex.id,
      config: modifiedDraftConfig,
    });

    // 4.4 Second publish (Version 2)
    const publishV2Result = await publishQuestionnaireInDb({
      gymId: apex.id,
    });
    assert.equal(publishV2Result.success, true, "Second publish must succeed.");
    assert.equal(publishV2Result.published?.version, publishedV1.version + 1, "Version number must increase monotonically.");

    // Recheck previous published version: it should now be ARCHIVED
    const archivedV1 = await prisma.questionnaireVersion.findUniqueOrThrow({
      where: { id: publishedV1.id },
    });
    assert.equal(archivedV1.status, "ARCHIVED", "Previous published version must transition to ARCHIVED status.");
    console.log("✓ Previous published version cleanly transitioned to ARCHIVED.");

    // =========================================================================
    // SECTION 5: EnquirySession Compatibility & Version Invariance
    // =========================================================================
    console.log("\n--- Section 5: EnquirySession Compatibility & Version Invariance ---");

    // Create a demo customer, lead, and enquiry session tied to archivedV1
    const testCustomer = await prisma.customer.create({
      data: {
        gymId: apex.id,
        phoneE164: `+15550099${Date.now().toString().slice(-4)}`,
        name: "Historical Enquiry Lead",
      },
    });

    const testLead = await prisma.lead.create({
      data: {
        gymId: apex.id,
        customerId: testCustomer.id,
        status: "NEW",
        calculatedPriority: "HIGH",
      },
    });

    const sessionWithV1 = await prisma.enquirySession.create({
      data: {
        gymId: apex.id,
        customerId: testCustomer.id,
        leadId: testLead.id,
        questionnaireVersionId: archivedV1.id,
        status: "ACTIVE",
      },
    });

    // Publish Version 3
    const publishV3Result = await publishQuestionnaireInDb({
      gymId: apex.id,
    });
    assert.equal(publishV3Result.success, true, "Publishing Version 3 must succeed.");

    // Verify existing session STILL points to archivedV1 and was NOT mutated
    const recheckedSession = await prisma.enquirySession.findUniqueOrThrow({
      where: { id: sessionWithV1.id },
    });
    assert.equal(
      recheckedSession.questionnaireVersionId,
      archivedV1.id,
      "CRITICAL: Existing enquiry session must retain its original questionnaire version!"
    );

    // Verify resolving the latest published version for a new session gets Version 3
    const currentPublished = await getPublishedQuestionnaireVersion(apex.id);
    assert.ok(currentPublished, "Current published version must exist.");
    assert.equal(
      currentPublished.version,
      publishV3Result.published?.version,
      "New sessions must resolve to the latest published questionnaire version."
    );
    console.log("✓ Enquiry session version invariance and new session resolution verified.");

    // Cleanup test session & lead
    await prisma.enquirySession.delete({ where: { id: sessionWithV1.id } });
    await prisma.lead.delete({ where: { id: testLead.id } });
    await prisma.customer.delete({ where: { id: testCustomer.id } });

    // =========================================================================
    // SECTION 6: Multi-Tenant Scoping & Cross-Gym Rejection
    // =========================================================================
    console.log("\n--- Section 6: Multi-Tenant Scoping & Cross-Gym Rejection ---");

    // Pulse Gym should have independent versions
    const pulseVersions = await listQuestionnaireVersionsForGym(pulse.id);
    const apexVersions = await listQuestionnaireVersionsForGym(apex.id);

    assert.ok(
      apexVersions.every((v) => v.gymId === apex.id),
      "All Apex versions must belong to Apex."
    );
    assert.ok(
      pulseVersions.every((v) => v.gymId === pulse.id),
      "All Pulse versions must belong to Pulse."
    );

    console.log("✓ Tenant isolation confirmed across questionnaire versions.");
    console.log("\n========================================================");
    console.log("ALL CHATBOT SETUP & QUESTIONNAIRE TESTS PASSED!");
    console.log("========================================================\n");
  } finally {
    // Restore pristine demo state for Apex Fitness
    await resetGymVersions(apex.id);
    await resetGymVersions(pulse.id);
    await ensureDraftExistsForGym(apex.id, apex.name);
    await publishQuestionnaireInDb({ gymId: apex.id });
    await ensureDraftExistsForGym(pulse.id, pulse.name);
    await publishQuestionnaireInDb({ gymId: pulse.id });
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("Test failed with error:", err);
  process.exit(1);
});
