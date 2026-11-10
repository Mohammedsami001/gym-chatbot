import "dotenv/config";
import assert from "node:assert/strict";
import { ensureSafeTestDatabase } from "./test-db-safety";

ensureSafeTestDatabase();

import { prisma } from "../src/lib/prisma";
import { processInboundMessage } from "../src/lib/conversation/engine";
import { validateCustomerName, isGreetingMessage } from "../src/lib/conversation/question-flow";

async function run() {
  console.log("==================================================================");
  console.log("   GymFlow Test Suite: WhatsApp Greeting & Name Validation Flow   ");
  console.log("==================================================================");

  // 1. UNIT TESTS: Greeting detection
  console.log("\n[Test 1] Unit Test: isGreetingMessage");
  assert.equal(isGreetingMessage("Hi"), true);
  assert.equal(isGreetingMessage("hi"), true);
  assert.equal(isGreetingMessage("HI!"), true);
  assert.equal(isGreetingMessage("  Hello  "), true);
  assert.equal(isGreetingMessage("Hey"), true);
  assert.equal(isGreetingMessage("Hi there!"), true);
  assert.equal(isGreetingMessage("Hello there"), true);
  assert.equal(isGreetingMessage("Good morning"), true);
  assert.equal(isGreetingMessage("Good afternoon"), true);
  assert.equal(isGreetingMessage("Good evening"), true);
  assert.equal(isGreetingMessage("Greetings"), true);
  assert.equal(isGreetingMessage("Hola"), true);
  assert.equal(isGreetingMessage("Yo"), true);
  assert.equal(isGreetingMessage("Sup"), true);
  assert.equal(isGreetingMessage("Namaste"), true);
  // Non-greetings
  assert.equal(isGreetingMessage("Rahul Sharma"), false);
  assert.equal(isGreetingMessage("25"), false);
  assert.equal(isGreetingMessage("Weight loss"), false);
  assert.equal(isGreetingMessage(""), false);
  console.log("  ✓ isGreetingMessage passed all test cases");

  // 2. UNIT TESTS: Name validation
  console.log("\n[Test 2] Unit Test: validateCustomerName");
  // Valid names
  const valid1 = validateCustomerName("Rahul Sharma");
  assert.equal(valid1.isValid, true);
  assert.equal(valid1.name, "Rahul Sharma");

  const valid2 = validateCustomerName("Ananya");
  assert.equal(valid2.isValid, true);
  assert.equal(valid2.name, "Ananya");

  const valid3 = validateCustomerName("Mary-Jane");
  assert.equal(valid3.isValid, true);
  assert.equal(valid3.name, "Mary-Jane");

  const valid4 = validateCustomerName("O'Connor");
  assert.equal(valid4.isValid, true);
  assert.equal(valid4.name, "O'Connor");

  const valid5 = validateCustomerName("José García");
  assert.equal(valid5.isValid, true);
  assert.equal(valid5.name, "José García");

  const valid6 = validateCustomerName("राहुल शर्मा");
  assert.equal(valid6.isValid, true);
  assert.equal(valid6.name, "राहुल शर्मा");

  // Conversational prefix stripping
  const validPrefix1 = validateCustomerName("My name is Rahul");
  assert.equal(validPrefix1.isValid, true);
  assert.equal(validPrefix1.name, "Rahul");

  const validPrefix2 = validateCustomerName("I am Vikram");
  assert.equal(validPrefix2.isValid, true);
  assert.equal(validPrefix2.name, "Vikram");

  const validPrefix3 = validateCustomerName("I'm Priya Patel");
  assert.equal(validPrefix3.isValid, true);
  assert.equal(validPrefix3.name, "Priya Patel");

  // Invalid names: greetings
  assert.equal(validateCustomerName("Hi").isValid, false);
  assert.equal(validateCustomerName("Hello").isValid, false);
  assert.equal(validateCustomerName("Hey").isValid, false);
  assert.equal(validateCustomerName("Good morning").isValid, false);
  assert.equal(validateCustomerName("Good evening").isValid, false);

  // Invalid names: placeholders / junk
  assert.equal(validateCustomerName("Test").isValid, false);
  assert.equal(validateCustomerName("testing").isValid, false);
  assert.equal(validateCustomerName("N/A").isValid, false);
  assert.equal(validateCustomerName("None").isValid, false);
  assert.equal(validateCustomerName("no").isValid, false);
  assert.equal(validateCustomerName("yes").isValid, false);
  assert.equal(validateCustomerName("asdf").isValid, false);
  assert.equal(validateCustomerName("12345").isValid, false);
  assert.equal(validateCustomerName("????").isValid, false);
  assert.equal(validateCustomerName("aaaa").isValid, false);
  assert.equal(validateCustomerName("a").isValid, false); // too short

  assert.equal(
    validateCustomerName("Hi").errorMessage,
    "Please enter your name so we can personalize your experience."
  );
  console.log("  ✓ validateCustomerName passed all test cases");

  // 3. INTEGRATION TESTS: Conversation Engine Flow
  const gym = await prisma.gym.findFirst({
    where: { slug: "demo-gym" },
  });
  assert.ok(gym, "demo-gym must exist in database");

  const testPhone = "+919999000099";

  // Cleanup any existing test data for this phone
  await prisma.customer.deleteMany({
    where: { gymId: gym.id, phoneE164: testPhone },
  });

  console.log("\n[Test 3] Scenario: New conversation starts with 'Hi'");
  const step1 = await processInboundMessage({
    gymId: gym.id,
    fromPhone: testPhone,
    text: "Hi",
    providerMessageId: `msg_${Date.now()}_1`,
  });

  assert.equal(step1.success, true);
  assert.ok(step1.messages.length >= 2, "Expected welcome message + question prompt");
  console.log("  Bot messages returned:", step1.messages.map((m) => m.text.substring(0, 40) + "..."));

  // Verify welcome message is sent
  assert.ok(
    step1.messages[0].text.toLowerCase().includes("welcome"),
    "First message should be welcome message"
  );
  // Verify first configured question is asked (name question)
  assert.ok(
    step1.messages[1].text.toLowerCase().includes("name"),
    "Second message should ask for name"
  );
  assert.equal(step1.currentQuestionKey, "customer_name", "Current question key must be customer_name");

  // Verify 'Hi' is NOT saved as customer name
  const custAfterStep1 = await prisma.customer.findUniqueOrThrow({
    where: { gymId_phoneE164: { gymId: gym.id, phoneE164: testPhone } },
    include: { enquirySessions: { include: { answers: true } } },
  });
  assert.equal(custAfterStep1.name, null, "'Hi' must NOT be saved as Customer.name");
  assert.equal(custAfterStep1.enquirySessions[0].answers.length, 0, "No answers should be recorded for 'Hi'");
  console.log("  ✓ 'Hi' initiated conversation without being stored as name or questionnaire answer");

  console.log("\n[Test 4] Scenario: User responds with invalid greeting 'Hello' to name question");
  const step2 = await processInboundMessage({
    gymId: gym.id,
    fromPhone: testPhone,
    text: "Hello",
    providerMessageId: `msg_${Date.now()}_2`,
  });

  assert.equal(step2.success, true);
  assert.equal(step2.currentQuestionKey, "customer_name", "Questionnaire must not advance on invalid name");
  assert.ok(
    step2.messages[0].text.includes("Please enter your name so we can personalize your experience."),
    `Expected prompt rejection message, got: ${step2.messages[0].text}`
  );

  const custAfterStep2 = await prisma.customer.findUniqueOrThrow({
    where: { gymId_phoneE164: { gymId: gym.id, phoneE164: testPhone } },
    include: { enquirySessions: { include: { answers: true } } },
  });
  assert.equal(custAfterStep2.name, null, "Customer name must remain null after invalid 'Hello'");
  assert.equal(custAfterStep2.enquirySessions[0].answers.length, 0, "No answer should be stored for 'Hello'");
  console.log("  ✓ 'Hello' was rejected, questionnaire remained on name question");

  console.log("\n[Test 5] Scenario: User responds with 'Test' to name question");
  const step3 = await processInboundMessage({
    gymId: gym.id,
    fromPhone: testPhone,
    text: "Test",
    providerMessageId: `msg_${Date.now()}_3`,
  });
  assert.equal(step3.currentQuestionKey, "customer_name");
  assert.ok(
    step3.messages[0].text.includes("Please enter your name so we can personalize your experience.")
  );
  console.log("  ✓ 'Test' was rejected as invalid name");

  console.log("\n[Test 6] Scenario: User enters valid name 'Rahul Sharma'");
  const step4 = await processInboundMessage({
    gymId: gym.id,
    fromPhone: testPhone,
    text: "Rahul Sharma",
    providerMessageId: `msg_${Date.now()}_4`,
  });

  assert.equal(step4.success, true);
  assert.equal(step4.currentQuestionKey, "age", "Must advance to age question after valid name");
  console.log("  Bot transition message:", step4.messages[0].text.substring(0, 50) + "...");
  assert.ok(
    step4.messages[0].text.includes("Nice to meet you, Rahul!"),
    "Expected friendly acknowledgment 'Nice to meet you, Rahul!'"
  );
  assert.ok(
    step4.messages[0].text.includes("How old are you?"),
    "Expected next question 'How old are you?'"
  );

  // Verify persistence in DB
  const custAfterStep4 = await prisma.customer.findUniqueOrThrow({
    where: { gymId_phoneE164: { gymId: gym.id, phoneE164: testPhone } },
    include: {
      lead: true,
      enquirySessions: {
        include: { answers: { where: { isCurrent: true } } },
      },
    },
  });
  assert.equal(custAfterStep4.name, "Rahul Sharma", "Customer.name must be 'Rahul Sharma'");
  const nameAnswer = custAfterStep4.enquirySessions[0].answers.find((a) => a.questionKey === "customer_name");
  assert.ok(nameAnswer, "customer_name answer must exist in DB");
  assert.equal(nameAnswer.value, "Rahul Sharma");
  console.log("  ✓ Valid name 'Rahul Sharma' correctly persisted to Customer and Lead record");

  console.log("\n[Test 7] Scenario: Answering next question (Age 26)");
  const step5 = await processInboundMessage({
    gymId: gym.id,
    fromPhone: testPhone,
    text: "26",
    providerMessageId: `msg_${Date.now()}_5`,
  });
  assert.equal(step5.success, true);
  assert.equal(step5.currentQuestionKey, "gender", "Must advance to gender question");
  console.log("  ✓ Age answer accepted and advanced to gender");

  console.log("\n[Test 8] Scenario: START OVER command resets properly and name validation remains active");
  const stepReset = await processInboundMessage({
    gymId: gym.id,
    fromPhone: testPhone,
    text: "START OVER",
    providerMessageId: `msg_${Date.now()}_6`,
  });
  assert.equal(stepReset.success, true);
  assert.equal(stepReset.currentQuestionKey, "customer_name");
  console.log("  ✓ Session restarted at customer_name question");

  // Clean up test phone
  await prisma.customer.deleteMany({
    where: { gymId: gym.id, phoneE164: testPhone },
  });

  console.log("\n==================================================================");
  console.log("   🎉 ALL TESTS PASSED SUCCESSFULLY!                             ");
  console.log("==================================================================");
}

run()
  .catch((e) => {
    console.error("Test failed:", e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());

