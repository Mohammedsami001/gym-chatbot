import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import type { Prisma, Gender, Priority, LeadStatus } from "@/generated/prisma/client";
import { normalizePhoneE164 } from "@/lib/conversation/phone";
import { validateCustomerName } from "@/lib/conversation/question-flow";
import { resolveTrialAppointmentDate } from "@/lib/conversation/trial-service";
import { invalidateGymCache } from "@/lib/gym-data";
import type {
  BotSailorInboundPayload,
  ParsedBotSailorData,
  BotSailorIngestResult,
  BotSailorIntegrationStats,
  BotSailorRecentEvent,
} from "./types";

/**
 * Validates the shared BotSailor webhook secret against BOTSAILOR_WEBHOOK_SECRET.
 * Uses timingSafeEqual to protect against timing side-channel attacks.
 */
export function validateBotSailorSecret(providedSecret?: string | null): boolean {
  const configuredSecret = process.env.BOTSAILOR_WEBHOOK_SECRET;

  if (!configuredSecret || !providedSecret) {
    return false;
  }

  const expectedBuffer = Buffer.from(configuredSecret.trim(), "utf8");
  const providedBuffer = Buffer.from(providedSecret.trim(), "utf8");

  if (expectedBuffer.length !== providedBuffer.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuffer, providedBuffer);
}

/**
 * Normalizes gender strings into Prisma Gender enum.
 */
function parseGender(raw: unknown): Gender | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  const val = raw.trim().toLowerCase();
  if (val === "male" || val === "m") return "MALE";
  if (val === "female" || val === "f") return "FEMALE";
  if (val === "other" || val === "non_binary") return "OTHER";
  if (val.includes("prefer") || val === "pnts") return "PREFER_NOT_TO_SAY";
  return null;
}

/**
 * Normalizes age into a safe integer between 14 and 100.
 */
function parseAge(raw: unknown): number | null {
  if (typeof raw === "number" && !isNaN(raw) && raw >= 14 && raw <= 100) {
    return Math.floor(raw);
  }
  if (typeof raw === "string") {
    const num = parseInt(raw.trim(), 10);
    if (!isNaN(num) && num >= 14 && num <= 100) {
      return num;
    }
  }
  return null;
}

/**
 * Parses and extracts lead and questionnaire data from a BotSailor webhook payload.
 * Supports standard BotSailor field paths, nested subscriber objects, custom fields, and variables.
 */
export function parseBotSailorPayload(
  rawBody: unknown,
  searchParams?: URLSearchParams
): ParsedBotSailorData {
  if (!rawBody || typeof rawBody !== "object") {
    throw new Error("Invalid request body. Expected JSON object from BotSailor.");
  }

  const body = rawBody as BotSailorInboundPayload;
  const anyBody = rawBody as Record<string, any>;

  // Optional debug logging of incoming BotSailor payload
  if (process.env.NODE_ENV !== "production") {
    console.log("[BotSailor Webhook] Incoming raw payload keys:", Object.keys(anyBody));
  }

  // 1. Extract phone number across various BotSailor schemas
  const rawPhone =
    body.phone ||
    body.phone_number ||
    body.whatsapp_number ||
    body.whatsapp_id ||
    body.mobile ||
    body.user_phone ||
    body.subscriber_id ||
    anyBody.from ||
    anyBody.sender ||
    anyBody.sender_phone ||
    anyBody.subscriber?.phone_number ||
    anyBody.subscriber?.phone ||
    anyBody.contact?.phone_number ||
    anyBody.contact?.phone ||
    anyBody.data?.phone_number ||
    anyBody.data?.phone ||
    (typeof body.custom_fields?.phone === "string" ? body.custom_fields.phone : "") ||
    (typeof body.custom_fields?.phone_number === "string" ? body.custom_fields.phone_number : "") ||
    (typeof body.answers?.phone === "string" ? body.answers.phone : "");

  if (!rawPhone || typeof rawPhone !== "string" || !rawPhone.trim()) {
    throw new Error("Missing required field: phone number (e.g. 'phone' or 'phone_number').");
  }

  const phoneE164 = normalizePhoneE164(rawPhone);

  // 2. Extract customer name
  let name: string | null = null;
  const rawName =
    body.name ||
    body.full_name ||
    body.customer_name ||
    anyBody.subscriber?.name ||
    anyBody.contact?.name ||
    (body.first_name ? `${body.first_name} ${body.last_name || ""}`.trim() : null) ||
    (anyBody.subscriber?.first_name
      ? `${anyBody.subscriber.first_name} ${anyBody.subscriber.last_name || ""}`.trim()
      : null) ||
    (typeof body.custom_fields?.name === "string" ? body.custom_fields.name : null) ||
    (typeof body.custom_fields?.full_name === "string" ? body.custom_fields.full_name : null) ||
    (typeof body.custom_fields?.first_name === "string"
      ? `${body.custom_fields.first_name} ${body.custom_fields.last_name || ""}`.trim()
      : null) ||
    (typeof body.answers?.name === "string" ? body.answers.name : null);

  if (rawName && typeof rawName === "string") {
    const check = validateCustomerName(rawName);
    if (check.isValid && check.name) {
      name = check.name;
    }
  }

  // 3. Extract age & gender
  const age =
    parseAge(body.age) ??
    parseAge(body.custom_fields?.age) ??
    parseAge(body.answers?.age);

  const gender =
    parseGender(body.gender) ??
    parseGender(body.custom_fields?.gender) ??
    parseGender(body.answers?.gender);

  // 4. Extract fitness goal
  const rawGoal =
    body.fitness_goal ||
    body.goal ||
    body.primary_goal ||
    (typeof body.custom_fields?.fitness_goal === "string" ? body.custom_fields.fitness_goal : null) ||
    (typeof body.custom_fields?.goal === "string" ? body.custom_fields.goal : null) ||
    (typeof body.custom_fields?.primary_goal === "string" ? body.custom_fields.primary_goal : null) ||
    (typeof body.answers?.fitness_goal === "string" ? body.answers.fitness_goal : null) ||
    (typeof body.answers?.goal === "string" ? body.answers.goal : null);

  const fitnessGoal = typeof rawGoal === "string" && rawGoal.trim() ? rawGoal.trim() : null;

  // 5. Extract incoming message text if present
  const rawMessageText =
    body.message ||
    body.text ||
    body.message_text ||
    body.body ||
    body.content ||
    anyBody.last_message ||
    null;

  const messageText = typeof rawMessageText === "string" && rawMessageText.trim() ? rawMessageText.trim() : null;

  // 6. Gather all questionnaire answers and custom fields
  const answers: Record<string, unknown> = {};

  if (name) answers["customer_name"] = name;
  if (age) answers["age"] = age;
  if (gender) answers["gender"] = gender.toLowerCase();
  if (fitnessGoal) {
    answers["primary_goal"] = fitnessGoal;
    answers["fitness_goal"] = fitnessGoal;
  }
  if (messageText) {
    answers["inquiry_message"] = messageText;
  }

  // Merge custom_fields, answers, input_data, or variables
  const nestedSources = [
    body.custom_fields,
    body.answers,
    body.variables,
    body.input_data,
  ];

  for (const source of nestedSources) {
    if (source && typeof source === "object" && !Array.isArray(source)) {
      for (const [k, v] of Object.entries(source)) {
        if (v !== undefined && v !== null && v !== "") {
          const cleanKey = k.toLowerCase().trim().replace(/[\s\-]/g, "_");
          answers[cleanKey] = v;
        }
      }
    }
  }

  // Also extract recognized flat fields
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
  ];

  for (const k of flatFieldKeys) {
    if (body[k] !== undefined && body[k] !== null && body[k] !== "") {
      answers[k] = body[k];
    }
  }

  // 7. Extract trial booking if present
  const rawTrialDate =
    body.trial_date ||
    body.appointment_date ||
    body.trial_requested_for ||
    (typeof body.custom_fields?.trial_date === "string" ? body.custom_fields.trial_date : null) ||
    (typeof body.custom_fields?.appointment_date === "string" ? body.custom_fields.appointment_date : null) ||
    (typeof body.answers?.trial_date === "string" ? body.answers.trial_date : null);

  const rawSlot =
    body.slot ||
    body.trial_slot ||
    body.time_slot ||
    body.preferred_time ||
    (typeof body.custom_fields?.slot === "string" ? body.custom_fields.slot : null) ||
    (typeof body.custom_fields?.trial_slot === "string" ? body.custom_fields.trial_slot : null);

  const trialNotes =
    body.trial_notes ||
    body.notes ||
    (typeof body.custom_fields?.notes === "string" ? body.custom_fields.notes : undefined);

  let trialBooking: ParsedBotSailorData["trialBooking"] = null;
  if (rawTrialDate || rawSlot) {
    const slotOrDate = (rawTrialDate || rawSlot) || undefined;
    const requestedFor = resolveTrialAppointmentDate(slotOrDate);
    trialBooking = {
      requestedFor,
      notes: typeof trialNotes === "string" ? trialNotes : rawSlot ? `Slot: ${rawSlot}` : undefined,
    };
  }

  // 8. Extract target gym identifier
  const targetGymIdentifier =
    body.gym_slug ||
    body.gymSlug ||
    body.gym_id ||
    body.gymId ||
    body.gym ||
    searchParams?.get("gym") ||
    searchParams?.get("gym_slug") ||
    searchParams?.get("gym_id") ||
    null;

  return {
    phoneE164,
    name,
    age,
    gender,
    fitnessGoal,
    messageText,
    answers,
    trialBooking,
    targetGymIdentifier,
    rawPayload: body as Record<string, unknown>,
  };
}

/**
 * Checks whether an incoming BotSailor payload contains enough data to qualify as an actual lead submission.
 * Prevents casual messages (e.g. "HI", "Hello", "?") from generating incomplete/fake lead records.
 */
export function isLeadSubmission(parsed: ParsedBotSailorData): { isLead: boolean; reason?: string } {
  // Check 1: If a customer name was submitted and validated
  if (parsed.name) {
    return { isLead: true };
  }

  // Check 2: If age or gender was provided
  if (parsed.age !== null || parsed.gender !== null) {
    return { isLead: true };
  }

  // Check 3: If a fitness goal was provided
  if (parsed.fitnessGoal) {
    return { isLead: true };
  }

  // Check 4: If a trial booking was requested
  if (parsed.trialBooking) {
    return { isLead: true };
  }

  // Check 5: If custom questionnaire fields were answered
  const nonMessageKeys = Object.keys(parsed.answers).filter(
    (k) => !["inquiry_message", "message", "text", "message_text"].includes(k)
  );

  if (nonMessageKeys.length > 0) {
    return { isLead: true };
  }

  // Casual greeting or non-lead text message
  return {
    isLead: false,
    reason: "Message received; no lead submission data.",
  };
}

/**
 * Resolves the destination Gym tenant from an identifier (slug or ID).
 * If targetGymIdentifier is provided, it validates that the gym exists and is ACTIVE.
 * If omitted, it defaults to process.env.DEFAULT_GYM_SLUG or the first active gym.
 */
export async function resolveGym(targetGymIdentifier?: string | null) {
  if (targetGymIdentifier) {
    const bySlugOrId = await prisma.gym.findFirst({
      where: {
        OR: [{ slug: targetGymIdentifier }, { id: targetGymIdentifier }],
        status: "ACTIVE",
      },
      select: { id: true, name: true, slug: true },
    });

    if (!bySlugOrId) {
      throw new Error(`Invalid gym identifier: Gym '${targetGymIdentifier}' not found or inactive.`);
    }

    return bySlugOrId;
  }

  // If a default gym slug is configured in environment
  const defaultSlug = process.env.DEFAULT_GYM_SLUG;
  if (defaultSlug) {
    const defaultBySlug = await prisma.gym.findFirst({
      where: { slug: defaultSlug, status: "ACTIVE" },
      select: { id: true, name: true, slug: true },
    });
    if (defaultBySlug) return defaultBySlug;
  }

  // Fallback to the first active gym in database
  const fallbackGym = await prisma.gym.findFirst({
    where: { status: "ACTIVE" },
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true, slug: true },
  });

  if (!fallbackGym) {
    throw new Error("No active gym found in the system to assign lead.");
  }

  return fallbackGym;
}

/**
 * Records a failed webhook event in ActivityEvent for troubleshooting.
 */
export async function recordBotSailorFailedActivity(params: {
  gymId?: string;
  errorSummary: string;
  phoneE164?: string;
}) {
  try {
    let resolvedGymId = params.gymId;
    if (!resolvedGymId) {
      const defaultGym = await prisma.gym.findFirst({
        where: { status: "ACTIVE" },
        select: { id: true },
      });
      resolvedGymId = defaultGym?.id;
    }

    if (!resolvedGymId) return;

    await prisma.activityEvent.create({
      data: {
        gymId: resolvedGymId,
        type: "BOTSAILOR_WEBHOOK_FAILED",
        description: `BotSailor webhook error: ${params.errorSummary}`,
        metadata: {
          source: "BOTSAILOR",
          status: "FAILED",
          phoneE164: params.phoneE164 || "unknown",
          errorSummary: params.errorSummary,
        },
      },
    });

    invalidateGymCache(resolvedGymId);
  } catch (logErr) {
    console.error("Failed to record BotSailor activity failure:", logErr);
  }
}

/**
 * Core business ingestion:
 * - Validates lead threshold (skipping simple greetings)
 * - Checks duplicates by [gymId, phoneE164]
 * - Saves or updates Customer, Lead, EnquirySession, AnswerHistory, and TrialRequest
 * - Records ActivityEvent and invalidates cache
 */
export async function ingestBotSailorSubmission(
  parsed: ParsedBotSailorData
): Promise<BotSailorIngestResult> {
  const gym = await resolveGym(parsed.targetGymIdentifier);

  const { phoneE164, name, age, gender, fitnessGoal, answers, trialBooking } = parsed;

  // 1. Verify lead qualification threshold
  const qualification = isLeadSubmission(parsed);

  if (!qualification.isLead) {
    // Record skipped activity without creating fake lead records
    await prisma.activityEvent.create({
      data: {
        gymId: gym.id,
        type: "BOTSAILOR_WEBHOOK_SKIPPED",
        description: qualification.reason || "Message received; no lead submission data.",
        metadata: {
          source: "BOTSAILOR",
          status: "SKIPPED",
          phoneE164,
          reason: qualification.reason,
          messagePreview: parsed.messageText ? parsed.messageText.slice(0, 80) : undefined,
        },
      },
    });

    invalidateGymCache(gym.id);

    return {
      success: true,
      status: "skipped",
      action: "skipped",
      message: "Webhook event acknowledged; no lead created because payload did not contain qualification data.",
      reason: qualification.reason,
      gymId: gym.id,
      gymName: gym.name,
      customerPhone: phoneE164,
    };
  }

  // 2. Duplicate Check: Look up customer by [gymId, phoneE164]
  const existingCustomer = await prisma.customer.findUnique({
    where: {
      gymId_phoneE164: {
        gymId: gym.id,
        phoneE164,
      },
    },
    include: {
      lead: true,
    },
  });

  const isExisting = !!existingCustomer;

  return prisma.$transaction(async (tx) => {
    let customerId: string;
    let leadId: string;
    let customerName = name;
    let action: "created" | "updated" = "created";
    let leadStatus: LeadStatus = trialBooking ? "TRIAL_BOOKED" : "NEW";
    let leadPriority: Priority = trialBooking ? "HIGH" : fitnessGoal ? "HIGH" : "MEDIUM";

    if (existingCustomer) {
      action = "updated";
      customerId = existingCustomer.id;

      // Update customer profile if new fields provided
      const updateData: Prisma.CustomerUpdateInput = {};
      if (name && name !== existingCustomer.name) updateData.name = name;
      if (age && age !== existingCustomer.age) updateData.age = age;
      if (gender && gender !== existingCustomer.gender) updateData.gender = gender;

      if (Object.keys(updateData).length > 0) {
        const updatedCust = await tx.customer.update({
          where: { id: customerId },
          data: updateData,
        });
        customerName = updatedCust.name;
      } else {
        customerName = existingCustomer.name;
      }

      // Resolve existing lead
      let lead = existingCustomer.lead;
      if (!lead) {
        lead = await tx.lead.create({
          data: {
            gymId: gym.id,
            customerId,
            status: leadStatus,
            calculatedPriority: leadPriority,
          },
        });
      } else {
        // Reopen lost/converted lead or escalate if trial booked
        const leadUpdateData: Prisma.LeadUpdateInput = {
          updatedAt: new Date(),
        };

        if (lead.status === "LOST" || lead.status === "CONVERTED") {
          leadUpdateData.status = leadStatus;
          leadUpdateData.closedAt = null;
        } else if (trialBooking && lead.status !== "TRIAL_BOOKED") {
          leadUpdateData.status = "TRIAL_BOOKED";
        }

        if (trialBooking) {
          leadUpdateData.calculatedPriority = "HIGH";
        }

        lead = await tx.lead.update({
          where: { id: lead.id },
          data: leadUpdateData,
        });
      }

      leadId = lead.id;
      leadStatus = lead.status;
      leadPriority = lead.calculatedPriority;
    } else {
      // Create new Customer
      const newCustomer = await tx.customer.create({
        data: {
          gymId: gym.id,
          phoneE164,
          name: name || null,
          age: age || null,
          gender: gender || null,
        },
      });

      customerId = newCustomer.id;

      // Create new Lead
      const newLead = await tx.lead.create({
        data: {
          gymId: gym.id,
          customerId,
          status: leadStatus,
          calculatedPriority: leadPriority,
        },
      });

      leadId = newLead.id;
    }

    // 3. Resolve or create EnquirySession for storing answers
    let session = await tx.enquirySession.findFirst({
      where: {
        gymId: gym.id,
        customerId,
        leadId,
      },
      orderBy: { startedAt: "desc" },
    });

    if (!session) {
      session = await tx.enquirySession.create({
        data: {
          gymId: gym.id,
          customerId,
          leadId,
          status: "COMPLETED",
          completedAt: new Date(),
        },
      });
    }

    // 4. Persist all questionnaire answers into AnswerHistory
    let answersCount = 0;
    const answerEntries = Object.entries(answers);

    for (const [key, val] of answerEntries) {
      if (val === undefined || val === null || val === "") continue;

      const existingAnswers = await tx.answerHistory.findMany({
        where: {
          sessionId: session.id,
          questionKey: key,
        },
        orderBy: { revision: "desc" },
      });

      const maxRevision = existingAnswers.length > 0 ? existingAnswers[0].revision : 0;

      if (existingAnswers.length > 0) {
        await tx.answerHistory.updateMany({
          where: {
            sessionId: session.id,
            questionKey: key,
            isCurrent: true,
          },
          data: { isCurrent: false },
        });
      }

      await tx.answerHistory.create({
        data: {
          sessionId: session.id,
          questionKey: key,
          value: val as Prisma.InputJsonValue,
          revision: maxRevision + 1,
          isCurrent: true,
        },
      });

      answersCount++;
    }

    // 5. Handle Free Trial Request if provided
    let trialBooked = false;
    if (trialBooking) {
      const existingTrial = await tx.trialRequest.findFirst({
        where: {
          gymId: gym.id,
          customerId,
          leadId,
          status: "PENDING",
        },
        orderBy: { createdAt: "desc" },
      });

      if (existingTrial) {
        await tx.trialRequest.update({
          where: { id: existingTrial.id },
          data: {
            requestedFor: trialBooking.requestedFor,
            notes: trialBooking.notes ?? existingTrial.notes,
            updatedAt: new Date(),
          },
        });
      } else {
        await tx.trialRequest.create({
          data: {
            gymId: gym.id,
            customerId,
            leadId,
            enquirySessionId: session.id,
            requestedFor: trialBooking.requestedFor,
            notes: trialBooking.notes,
            status: "PENDING",
          },
        });
      }

      trialBooked = true;
    }

    // 6. Create Activity Log Event
    await tx.activityEvent.create({
      data: {
        gymId: gym.id,
        customerId,
        leadId,
        sessionId: session.id,
        type: isExisting ? "BOTSAILOR_LEAD_UPDATED" : "BOTSAILOR_LEAD_CREATED",
        description: isExisting
          ? `Lead updated via BotSailor WhatsApp chatbot (${answersCount} answers recorded)`
          : `New lead created from BotSailor WhatsApp chatbot`,
        metadata: {
          source: "BOTSAILOR",
          status: "SUCCESS",
          action,
          phoneE164,
          answersCount,
          trialBooked,
        },
      },
    });

    // 7. Invalidate generation-tracked tenant cache so dashboard updates immediately
    invalidateGymCache(gym.id);

    return {
      success: true,
      status: "success",
      action,
      message: isExisting
        ? `Successfully updated existing lead for ${phoneE164} at ${gym.name}.`
        : `Successfully created new lead for ${phoneE164} at ${gym.name}.`,
      gymId: gym.id,
      gymName: gym.name,
      customerId,
      leadId,
      customerPhone: phoneE164,
      customerName,
      leadStatus,
      leadPriority,
      trialBooked,
      answersCount,
    };
  });
}

/**
 * Formats relative time (e.g. "Just now", "5m ago", "2h ago").
 */
function formatTimeAgo(date: Date): string {
  const seconds = Math.floor((Date.now() - date.getTime()) / 1000);
  if (seconds < 60) return "Just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

/**
 * Aggregates integration metrics and recent event feed for the Dashboard Settings area.
 */
export async function getBotSailorIntegrationStats(gymId: string): Promise<BotSailorIntegrationStats> {
  const isConfigured = Boolean(process.env.BOTSAILOR_WEBHOOK_SECRET);
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "https://gym-chatbot-rho.vercel.app";
  const webhookUrl = `${baseUrl}/api/webhook/botsailor`;

  const events = await prisma.activityEvent.findMany({
    where: {
      gymId,
      type: { startsWith: "BOTSAILOR_" },
    },
    orderBy: { createdAt: "desc" },
    take: 10,
    include: {
      customer: {
        select: { name: true, phoneE164: true },
      },
    },
  });

  const [totalSuccess, totalSkipped, totalFailed] = await Promise.all([
    prisma.activityEvent.count({
      where: {
        gymId,
        type: { in: ["BOTSAILOR_LEAD_CREATED", "BOTSAILOR_LEAD_UPDATED"] },
      },
    }),
    prisma.activityEvent.count({
      where: {
        gymId,
        type: "BOTSAILOR_WEBHOOK_SKIPPED",
      },
    }),
    prisma.activityEvent.count({
      where: {
        gymId,
        type: "BOTSAILOR_WEBHOOK_FAILED",
      },
    }),
  ]);

  const lastSuccessEvent = events.find(
    (e) => e.type === "BOTSAILOR_LEAD_CREATED" || e.type === "BOTSAILOR_LEAD_UPDATED"
  );
  const lastReceivedEvent = events[0];

  const recentEvents: BotSailorRecentEvent[] = events.map((event) => {
    let status: "SUCCESS" | "SKIPPED" | "FAILED" = "SUCCESS";
    if (event.type === "BOTSAILOR_WEBHOOK_SKIPPED") status = "SKIPPED";
    else if (event.type === "BOTSAILOR_WEBHOOK_FAILED") status = "FAILED";

    const meta = event.metadata as Record<string, unknown> | null;
    const phone = (meta?.phoneE164 as string) || event.customer?.phoneE164;
    const name = event.customer?.name || (meta?.customerName as string) || undefined;

    return {
      id: event.id,
      type: event.type,
      status,
      description: event.description,
      phoneE164: phone,
      customerName: name,
      createdAt: event.createdAt.toISOString(),
      timeAgo: formatTimeAgo(event.createdAt),
    };
  });

  return {
    isConfigured,
    webhookUrl,
    totalSubmissions: totalSuccess + totalSkipped + totalFailed,
    totalSuccess,
    totalSkipped,
    totalFailed,
    lastSuccessAt: lastSuccessEvent ? formatTimeAgo(lastSuccessEvent.createdAt) : null,
    lastReceivedAt: lastReceivedEvent ? formatTimeAgo(lastReceivedEvent.createdAt) : null,
    recentEvents,
  };
}
