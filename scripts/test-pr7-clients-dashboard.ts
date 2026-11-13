import "dotenv/config";
import assert from "node:assert/strict";
import { ensureSafeTestDatabase, validateSyntheticTestPhones } from "./test-db-safety";

// Guard database access BEFORE importing Prisma client
ensureSafeTestDatabase();

const GYM_A_SLUG = "pr7-crm-dashboard-gym-a";
const GYM_B_SLUG = "pr7-crm-dashboard-gym-b";

import { prisma } from "../src/lib/prisma";
import {
  listLeadsForGym,
  getClientsSummaryMetricsForGym,
  extractFitnessGoal,
  extractMembershipPreference,
} from "../src/lib/gym-data";
import { resolveCustomerProfileDisplay } from "../src/service/leads/profile-resolver";
import { createFollowUpInDb, completeFollowUpInDb } from "../src/lib/lead-mutations";

// Synthetic phones strictly matching +91987650xxxx
const PHONE_1 = "+919876507001";
const PHONE_2 = "+919876507002";
const PHONE_3 = "+919876507003";
const PHONE_4 = "+919876507004";
const PHONE_5 = "+919876507005";
const PHONE_GYM_B = "+919876507099";

const ALL_SYNTHETIC_PHONES = [PHONE_1, PHONE_2, PHONE_3, PHONE_4, PHONE_5, PHONE_GYM_B];

validateSyntheticTestPhones(ALL_SYNTHETIC_PHONES);

async function cleanupTestData() {
  const gyms = await prisma.gym.findMany({
    where: { slug: { in: [GYM_A_SLUG, GYM_B_SLUG] } },
    select: { id: true },
  });

  if (gyms.length > 0) {
    const gymIds = gyms.map((g) => g.id);
    await prisma.followUp.deleteMany({ where: { gymId: { in: gymIds } } });
    await prisma.activityEvent.deleteMany({ where: { gymId: { in: gymIds } } });
    await prisma.trialRequest.deleteMany({ where: { gymId: { in: gymIds } } });
    await prisma.answerHistory.deleteMany({
      where: { session: { gymId: { in: gymIds } } },
    });
    await prisma.enquirySession.deleteMany({ where: { gymId: { in: gymIds } } });
    await prisma.lead.deleteMany({ where: { gymId: { in: gymIds } } });
    await prisma.customer.deleteMany({ where: { gymId: { in: gymIds } } });
    await prisma.membershipPlan.deleteMany({ where: { gymId: { in: gymIds } } });
    await prisma.gym.deleteMany({ where: { id: { in: gymIds } } });
  }
}

async function runTests() {
  console.log("=== PR7: Complete Clients CRM Dashboard Test Suite ===");
  await cleanupTestData();

  try {
    // 1. Setup Test Gyms
    console.log("-> 1. Setting up Test Gym A and Gym B...");
    const gymA = await prisma.gym.create({
      data: {
        name: "PR7 Apex Fitness",
        slug: GYM_A_SLUG,
        status: "ACTIVE",
      },
    });

    const gymB = await prisma.gym.create({
      data: {
        name: "PR7 Pulse Gym",
        slug: GYM_B_SLUG,
        status: "ACTIVE",
      },
    });

    // Plans for Gym A
    const annualPlan = await prisma.membershipPlan.create({
      data: {
        gymId: gymA.id,
        name: "Annual Elite Pass",
        price: 18000,
        currency: "INR",
        durationDays: 365,
        durationLabel: "12 Months",
        isActive: true,
        benefits: ["Full Gym Access", "Locker Room", "Trainer Consult"],
      },
    });

    // 2. Create Diverse Leads in Gym A
    console.log("-> 2. Creating test leads with diverse statuses and relations in Gym A...");

    // Lead 1: NEW, LOW priority, no follow-up
    const cust1 = await prisma.customer.create({
      data: {
        gymId: gymA.id,
        phoneE164: PHONE_1,
        name: "Alice Prospect",
        age: 26,
        gender: "FEMALE",
      },
    });
    const lead1 = await prisma.lead.create({
      data: {
        gymId: gymA.id,
        customerId: cust1.id,
        status: "NEW",
        calculatedPriority: "LOW",
        enquiryProgress: "GREETING_ONLY",
        createdAt: new Date("2026-01-01T10:00:00Z"),
      },
    });

    // Lead 2: INTERESTED, MEDIUM priority, followUpRequired = true, PENDING
    const cust2 = await prisma.customer.create({
      data: {
        gymId: gymA.id,
        phoneE164: PHONE_2,
        name: "Bob Explorer",
        age: 32,
        gender: "MALE",
      },
    });
    const lead2 = await prisma.lead.create({
      data: {
        gymId: gymA.id,
        customerId: cust2.id,
        status: "INTERESTED",
        calculatedPriority: "MEDIUM",
        enquiryProgress: "DETAILS_SUBMITTED",
        followUpRequired: true,
        followUpStatus: "PENDING",
        followUpNotes: "Customer requested a call about personal training.",
        createdAt: new Date("2026-01-02T10:00:00Z"),
      },
    });
    const session2 = await prisma.enquirySession.create({
      data: {
        gymId: gymA.id,
        customerId: cust2.id,
        leadId: lead2.id,
        status: "COMPLETED",
        startedAt: new Date("2026-01-02T10:05:00Z"),
        completedAt: new Date("2026-01-02T10:15:00Z"),
        lastCustomerActivityAt: new Date("2026-01-02T10:14:00Z"),
      },
    });
    await prisma.answerHistory.createMany({
      data: [
        {
          sessionId: session2.id,
          questionKey: "goal",
          value: "Muscle Gain",
          isCurrent: true,
        },
        {
          sessionId: session2.id,
          questionKey: "plan",
          value: "Annual Elite Pass",
          isCurrent: true,
        },
      ],
    });

    // Lead 3: TRIAL_BOOKED, HIGH priority, active TrialRequest
    const cust3 = await prisma.customer.create({
      data: {
        gymId: gymA.id,
        phoneE164: PHONE_3,
        name: "Charlie Trial",
        age: 28,
        gender: "MALE",
      },
    });
    const lead3 = await prisma.lead.create({
      data: {
        gymId: gymA.id,
        customerId: cust3.id,
        status: "TRIAL_BOOKED",
        calculatedPriority: "HIGH",
        enquiryProgress: "TRIAL_REQUESTED",
        createdAt: new Date("2026-01-03T10:00:00Z"),
      },
    });
    await prisma.trialRequest.create({
      data: {
        gymId: gymA.id,
        customerId: cust3.id,
        leadId: lead3.id,
        requestedFor: new Date("2026-01-05T09:00:00Z"),
        status: "PENDING",
        notes: "Prefers morning workout trial session.",
      },
    });

    // Lead 4: CONVERTED, convertedPlanId set
    const cust4 = await prisma.customer.create({
      data: {
        gymId: gymA.id,
        phoneE164: PHONE_4,
        name: "Diana Joined",
        age: 29,
        gender: "FEMALE",
      },
    });
    const lead4 = await prisma.lead.create({
      data: {
        gymId: gymA.id,
        customerId: cust4.id,
        status: "CONVERTED",
        calculatedPriority: "HIGH",
        enquiryProgress: "TRIAL_REQUESTED",
        convertedPlanId: annualPlan.id,
        createdAt: new Date("2026-01-04T10:00:00Z"),
      },
    });

    // Lead 5: LOST, priority LOW
    const cust5 = await prisma.customer.create({
      data: {
        gymId: gymA.id,
        phoneE164: PHONE_5,
        name: "Evan Lost",
        age: 40,
        gender: "MALE",
      },
    });
    const lead5 = await prisma.lead.create({
      data: {
        gymId: gymA.id,
        customerId: cust5.id,
        status: "LOST",
        calculatedPriority: "LOW",
        enquiryProgress: "GREETING_ONLY",
        createdAt: new Date("2026-01-05T10:00:00Z"),
      },
    });

    // Create Gym B Lead (for tenant isolation check)
    const custGymB = await prisma.customer.create({
      data: {
        gymId: gymB.id,
        phoneE164: PHONE_GYM_B,
        name: "Zara GymB",
        age: 22,
        gender: "FEMALE",
      },
    });
    await prisma.lead.create({
      data: {
        gymId: gymB.id,
        customerId: custGymB.id,
        status: "NEW",
        calculatedPriority: "LOW",
        enquiryProgress: "GREETING_ONLY",
      },
    });

    // 3. Test listLeadsForGym returns all relations
    console.log("-> 3. Verifying listLeadsForGym returns full relations...");
    const gymALeads = await listLeadsForGym(gymA.id);
    assert.equal(gymALeads.length, 5, "Gym A must contain exactly 5 leads");

    const loadedLead2 = gymALeads.find((l) => l.id === lead2.id);
    assert.ok(loadedLead2, "Lead 2 must exist in Gym A");
    assert.ok(loadedLead2?.customer, "Lead 2 must have customer included");
    assert.ok(
      (loadedLead2?.enquirySessions?.length ?? 0) > 0,
      "Lead 2 must have enquirySessions included"
    );
    assert.equal(
      loadedLead2?.enquirySessions?.[0]?.answers?.length,
      2,
      "Lead 2 enquirySession must include answers"
    );

    const loadedLead3 = gymALeads.find((l) => l.id === lead3.id);
    assert.ok(
      (loadedLead3?.trialRequests?.length ?? 0) > 0,
      "Lead 3 must have trialRequests included"
    );

    const loadedLead4 = gymALeads.find((l) => l.id === lead4.id);
    assert.ok(loadedLead4?.convertedPlan, "Lead 4 must have convertedPlan included");
    assert.equal(loadedLead4?.convertedPlan?.name, "Annual Elite Pass");
    console.log("  ✓ listLeadsForGym relation tree verified.");

    // 4. Test Summary Metrics calculation
    console.log("-> 4. Verifying getClientsSummaryMetricsForGym counters...");
    const metrics = await getClientsSummaryMetricsForGym(gymA.id);
    assert.equal(metrics.totalClients, 5, "Total clients must be 5");
    assert.equal(metrics.activePipeline, 2, "Active pipeline must be 2 (NEW: 1, INTERESTED: 1)");
    assert.equal(metrics.trialBooked, 1, "Trial booked must be 1");
    assert.equal(metrics.converted, 1, "Converted must be 1");
    assert.equal(metrics.lost, 1, "Lost must be 1");
    assert.equal(metrics.followUpsDue, 1, "Follow-ups due must be 1 (Lead 2)");
    assert.equal(metrics.highPriority, 2, "High priority must be 2 (Lead 3 and Lead 4)");
    console.log("  ✓ Summary metrics computation verified.");

    // 5. Test Demographic & Preference resolution
    console.log("-> 5. Verifying demographic and preference resolvers...");
    const resolvedCust2 = resolveCustomerProfileDisplay({
      customer: cust2,
      latestSession: loadedLead2?.enquirySessions[0],
      sessions: loadedLead2?.enquirySessions,
      activities: loadedLead2?.activities,
    });
    assert.equal(resolvedCust2.name, "Bob Explorer");
    assert.equal(resolvedCust2.age, 32);
    assert.equal(resolvedCust2.gender, "MALE");

    const goal2 = extractFitnessGoal(loadedLead2?.enquirySessions, loadedLead2?.activities);
    assert.equal(goal2, "Muscle Gain");

    const pref2 = extractMembershipPreference(
      loadedLead2?.enquirySessions,
      loadedLead2?.activities,
      loadedLead2?.convertedPlan?.name
    );
    assert.equal(pref2, "Annual Elite Pass");

    const pref4 = extractMembershipPreference(
      loadedLead4?.enquirySessions,
      loadedLead4?.activities,
      loadedLead4?.convertedPlan?.name
    );
    assert.equal(pref4, "Annual Elite Pass", "Converted plan must take precedence for preference");
    console.log("  ✓ Profile and preference resolvers verified.");

    // 6. Test Multi-criteria Filtering & Search
    console.log("-> 6. Testing multi-criteria filtering and search logic...");
    // Free-text search
    const searchResult = gymALeads.filter((l) =>
      (l.customer.name || "").toLowerCase().includes("alice")
    );
    assert.equal(searchResult.length, 1);
    assert.equal(searchResult[0].id, lead1.id);

    // Status filter: TRIAL_BOOKED
    const trialBookedFilter = gymALeads.filter((l) => l.status === "TRIAL_BOOKED");
    assert.equal(trialBookedFilter.length, 1);
    assert.equal(trialBookedFilter[0].id, lead3.id);

    // Priority filter: HIGH
    const highPriorityFilter = gymALeads.filter(
      (l) => (l.priorityOverride || l.calculatedPriority) === "HIGH"
    );
    assert.equal(highPriorityFilter.length, 2);

    // Follow-up required filter
    const followUpFilter = gymALeads.filter(
      (l) => l.followUpRequired && l.followUpStatus === "PENDING"
    );
    assert.equal(followUpFilter.length, 1);
    assert.equal(followUpFilter[0].id, lead2.id);
    console.log("  ✓ Multi-criteria filtering logic verified.");

    // 7. Test Sorting & Pagination logic
    console.log("-> 7. Testing sorting and pagination slicing...");
    const sortedByCreatedDesc = [...gymALeads].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    assert.equal(sortedByCreatedDesc[0].id, lead5.id, "Newest lead must be Lead 5");
    assert.equal(
      sortedByCreatedDesc[sortedByCreatedDesc.length - 1].id,
      lead1.id,
      "Oldest lead must be Lead 1"
    );

    // Pagination chunking
    const pageSize = 2;
    const page1 = sortedByCreatedDesc.slice(0, pageSize);
    const page2 = sortedByCreatedDesc.slice(pageSize, pageSize * 2);
    const page3 = sortedByCreatedDesc.slice(pageSize * 2, pageSize * 3);
    assert.equal(page1.length, 2);
    assert.equal(page2.length, 2);
    assert.equal(page3.length, 1);
    console.log("  ✓ Sorting and pagination slicing verified.");

    // 8. Test Follow-up Lifecycle Actions in DB
    console.log("-> 8. Testing follow-up creation and completion...");
    // Schedule follow-up for lead1
    const scheduleRes = await createFollowUpInDb({
      gymId: gymA.id,
      leadId: lead1.id,
      scheduledAt: new Date(Date.now() + 86400000),
      notes: "Follow up with Alice regarding membership trial.",
    });
    assert.ok(scheduleRes.success, "createFollowUpInDb must succeed");

    const updatedLead1 = await prisma.lead.findUnique({
      where: { id: lead1.id },
      include: { followUps: true },
    });
    assert.equal(updatedLead1?.followUpRequired, true);
    assert.equal(updatedLead1?.followUpStatus, "PENDING");
    assert.equal(updatedLead1?.followUps.length, 1);

    // Complete follow-up for lead1
    const completeRes = await completeFollowUpInDb({
      gymId: gymA.id,
      leadId: lead1.id,
      followUpId: updatedLead1?.followUps[0].id,
      notes: "Completed call with Alice: Interested in joining next month.",
    });
    assert.ok(completeRes.success, "completeFollowUpInDb must succeed");

    const finalLead1 = await prisma.lead.findUnique({
      where: { id: lead1.id },
      include: { followUps: true },
    });
    assert.equal(finalLead1?.followUpStatus, "COMPLETED");
    assert.ok(finalLead1?.followUps[0].completedAt, "CompletedAt must be populated");
    console.log("  ✓ Follow-up lifecycle mutations verified.");

    // 9. Test Strict Tenant Isolation
    console.log("-> 9. Verifying strict tenant isolation...");
    const gymBLeads = await listLeadsForGym(gymB.id);
    assert.equal(gymBLeads.length, 1, "Gym B must only contain Gym B's leads");
    assert.equal(gymBLeads[0].customer.phoneE164, PHONE_GYM_B);

    const gymBMetrics = await getClientsSummaryMetricsForGym(gymB.id);
    assert.equal(gymBMetrics.totalClients, 1);
    assert.equal(gymBMetrics.converted, 0);

    // Verify gymA query does not include Gym B customer
    const crossCheck = gymALeads.find((l) => l.customer.phoneE164 === PHONE_GYM_B);
    assert.equal(crossCheck, undefined, "Gym A must NEVER see Gym B customer");
    console.log("  ✓ Tenant isolation strictly verified.");

    console.log("\n[PASS] All 9 PR7 Clients CRM Dashboard test suites passed successfully!");
  } finally {
    console.log("-> 10. Cleaning up synthetic test data...");
    await cleanupTestData();
    console.log("  ✓ Teardown complete.");
  }
}

runTests().catch((err) => {
  console.error("FATAL in test-pr7-clients-dashboard:", err);
  process.exit(1);
});
