import "dotenv/config";
import { ensureSafeTestDatabase, validateSyntheticTestPhones } from "./test-db-safety";

interface SubmissionPayload {
  phone: string;
  first_name?: string;
  last_name?: string;
  age?: number;
  gender?: string;
  fitness_goal?: string;
  trial_date?: string;
  slot?: string;
  custom_fields?: Record<string, string>;
  message?: string;
  gym_slug?: string;
}

const DEFAULT_LOCAL_ENDPOINT = "http://localhost:3000/api/webhook/botsailor";
const DEFAULT_TEST_PHONE = "+919999000888";

async function main() {
  const args = process.argv.slice(2);
  const isCleanup = args.includes("--cleanup");
  const allowRemoteTarget = args.includes("--allow-remote-target");

  // Webhook URL can be passed via --url=<url>, positional arg, or BOTSAILOR_WEBHOOK_URL env var
  let targetUrl = process.env.BOTSAILOR_WEBHOOK_URL || DEFAULT_LOCAL_ENDPOINT;
  const urlArg = args.find((a) => a.startsWith("--url="));
  if (urlArg) {
    targetUrl = urlArg.split("=")[1];
  } else {
    const nonFlag = args.find((a) => !a.startsWith("--"));
    if (nonFlag) targetUrl = nonFlag;
  }

  const parsedTarget = new URL(targetUrl);
  const isLocalhost =
    parsedTarget.hostname === "localhost" || parsedTarget.hostname === "127.0.0.1";
  if (!isLocalhost && !allowRemoteTarget) {
    throw new Error(
      `SAFETY VIOLATION: Refusing to send test traffic to non-local URL '${parsedTarget.origin}'. Pass --allow-remote-target explicitly to target staging/deployed URLs.`
    );
  }

  // Target gym can be passed via --gym=<slug_or_id>, defaults to BOTSAILOR_GYM_SLUG or DEFAULT_GYM_SLUG
  const gymArg = args.find((a) => a.startsWith("--gym="));
  const targetGym = gymArg
    ? gymArg.split("=")[1]
    : process.env.BOTSAILOR_GYM_SLUG || process.env.DEFAULT_GYM_SLUG || "demo-gym";

  const secret = process.env.BOTSAILOR_WEBHOOK_SECRET || "botsailor_gymflow_secret_key_2026";
  const testPhone = process.env.TEST_PHONE || DEFAULT_TEST_PHONE;
  validateSyntheticTestPhones([testPhone], [DEFAULT_TEST_PHONE]);

  console.log("============================================================");
  console.log("   GymFlow: BotSailor Webhook Verification Script           ");
  console.log("============================================================");
  console.log(`Target URL: ${targetUrl}`);
  console.log(`Target Gym: ${targetGym}`);
  console.log(`Auth Mode : Query Parameter (?secret=***) & Header (X-BotSailor-Secret)`);
  console.log(`Test Phone: ${testPhone}`);
  console.log(`Cleanup   : ${isCleanup ? "ENABLED" : "DISABLED"}`);
  console.log("------------------------------------------------------------\n");

  if (isCleanup) {
    ensureSafeTestDatabase();
    if (process.env.DATABASE_URL) {
      console.log(`[Cleanup] Removing test records for phone ${testPhone} across all gyms from database...`);
      try {
        const { prisma } = await import("../src/lib/prisma");
        const customers = await prisma.customer.findMany({
          where: { phoneE164: testPhone },
          include: { enquirySessions: true },
        });

        for (const customer of customers) {
          const sessionIds = customer.enquirySessions.map((s) => s.id);
          await prisma.activityEvent.deleteMany({
            where: {
              OR: [{ customerId: customer.id }, { sessionId: { in: sessionIds } }],
            },
          });
          await prisma.answerHistory.deleteMany({
            where: { sessionId: { in: sessionIds } },
          });
          await prisma.trialRequest.deleteMany({
            where: { customerId: customer.id },
          });
          await prisma.enquirySession.deleteMany({
            where: { customerId: customer.id },
          });
          await prisma.lead.deleteMany({
            where: { customerId: customer.id },
          });
          await prisma.customer.delete({
            where: { id: customer.id },
          });
        }
        if (customers.length > 0) {
          console.log(`[Cleanup] Successfully removed ${customers.length} customer records for ${testPhone}.\n`);
        } else {
          console.log(`[Cleanup] No customer found with phone ${testPhone}.\n`);
        }
        await prisma.$disconnect();
      } catch (err: unknown) {
        console.warn(`[Cleanup Warning] Could not connect to database for cleanup: ${(err as Error).message}\n`);
      }
    } else {
      console.log("[Cleanup] DATABASE_URL not set in environment; skipping DB cleanup.\n");
    }
  }

  // Realistic sample lead payload representing a complete BotSailor questionnaire submission
  const payload: SubmissionPayload = {
    phone: testPhone,
    first_name: "Rahul",
    last_name: "Verma",
    age: 28,
    gender: "male",
    fitness_goal: "Weight Loss & Functional Fitness",
    trial_date: "2026-11-20",
    slot: "evening",
    gym_slug: targetGym,
    custom_fields: {
      workout_frequency: "3-4 days/week",
      experience_level: "Beginner",
      preferred_time: "7:00 PM",
      health_conditions: "None",
      budget: "₹2,500/month",
    },
    message: "I am interested in taking a free trial this Friday evening.",
  };

  // Construct request URL. Append secret & gym to query param to test BotSailor URL parameter handling
  const parsedUrl = new URL(targetUrl);
  parsedUrl.searchParams.set("secret", secret);
  if (targetGym) {
    parsedUrl.searchParams.set("gym", targetGym);
  }

  console.log(`[1/2] Sending test lead submission to ${targetUrl} (secret hidden)...`);
  const startTime = Date.now();

  try {
    const res = await fetch(parsedUrl.toString(), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-BotSailor-Secret": secret,
      },
      body: JSON.stringify(payload),
    });

    const elapsed = Date.now() - startTime;
    console.log(`[2/2] Response received in ${elapsed}ms:`);
    console.log(`HTTP Status: ${res.status} ${res.statusText}`);

    const resText = await res.text();
    try {
      const json = JSON.parse(resText);
      console.log("Response Body (JSON):");
      console.log(JSON.stringify(json, null, 2));

      if (res.ok && json.success) {
        console.log("\n============================================================");
        console.log("  ✔ SUCCESS: BotSailor lead submission processed cleanly!");
        console.log(`  Lead ID   : ${json.leadId || "N/A"}`);
        console.log(`  Customer  : ${json.customerName} (${json.customerPhone})`);
        console.log(`  Action    : ${json.action}`);
        console.log(`  Status    : ${json.leadStatus}`);
        console.log(`  Answers   : ${json.answersCount} saved to AnswerHistory`);
        console.log(`  Trial     : ${json.trialBooked ? "BOOKED (PENDING)" : "No trial"}`);
        console.log("============================================================\n");
      } else {
        console.error("\n[Error] Endpoint returned an error response.");
      }
    } catch {
      console.log("Response Body (Raw Text):", resText);
    }
  } catch (err: unknown) {
    console.error("\n[Fatal Request Error] Failed to connect to webhook endpoint:");
    console.error((err as Error).message);
  }
}

main().catch((err) => {
  console.error("Verification script failed:", err);
  process.exit(1);
});

