
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { hashPassword } from "../src/lib/auth/password";

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL is not configured");
}

const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter });

const gyms = [
  {
    name: "Apex Fitness",
    slug: "apex-fitness",
    plans: [
      {
        name: "Monthly Fitness",
        durationDays: 30,
        durationLabel: "1 Month",
        price: 2500,
        description: "Standard monthly membership with full gym floor and locker access.",
        benefits: ["Gym access", "Locker access", "General fitness orientation"],
        trialOffer: "1-Day Free Trial",
        isActive: true,
      },
      {
        name: "Quarterly Strength",
        durationDays: 90,
        durationLabel: "3 Months",
        price: 7000,
        offerPrice: 6200,
        description: "Popular 3-month commitment with discount and fitness assessment.",
        benefits: ["All gym equipment", "Locker room", "Steam room", "1 Free fitness assessment"],
        trialOffer: "Free 1-on-1 Fitness Assessment",
        isActive: true,
      },
      {
        name: "Annual Premium",
        durationDays: 365,
        durationLabel: "1 Year",
        price: 22000,
        offerPrice: 19999,
        description: "All-inclusive yearly pass with personal training consultation and premium perks.",
        benefits: ["24/7 access", "Premium locker", "Steam & sauna", "Personal training consultation", "Unlimited group classes"],
        trialOffer: "Complimentary PT Trial Session",
        isActive: true,
      },
      {
        name: "Off-Peak Student (Archived)",
        durationDays: 30,
        durationLabel: "1 Month (Off-Peak)",
        price: 1500,
        description: "Seasonal student discount plan valid 11 AM - 4 PM only. Currently archived.",
        benefits: ["Gym floor (11 AM - 4 PM)", "Student ID required"],
        isActive: false,
      },
    ],
  },
  {
    name: "Pulse Gym",
    slug: "pulse-gym",
    plans: [
      {
        name: "Monthly Basic",
        durationDays: 30,
        durationLabel: "1 Month",
        price: 1200,
        description: "Affordable basic membership for regular workouts.",
        benefits: ["Gym access"],
        isActive: true,
      },
      {
        name: "Quarterly Fitness",
        durationDays: 90,
        durationLabel: "3 Months",
        price: 3200,
        offerPrice: 2999,
        description: "Quarterly package with free group fitness classes.",
        benefits: ["Gym access", "Group classes"],
        trialOffer: "Free Group Class Pass",
        isActive: true,
      },
    ],
  },
  {
    name: "Urban Strength",
    slug: "urban-strength",
    plans: [
      {
        name: "Strength Monthly",
        durationDays: 30,
        durationLabel: "1 Month",
        price: 1800,
        description: "Full access to heavy lifting equipment and cardio section.",
        benefits: ["Strength equipment", "Gym access"],
        isActive: true,
      },
      {
        name: "Strength Annual",
        durationDays: 365,
        durationLabel: "1 Year",
        price: 16000,
        offerPrice: 14500,
        description: "Comprehensive annual strength training package with coaching consultation.",
        benefits: ["Strength equipment", "Coaching consultation"],
        trialOffer: "Free Form Check Session",
        isActive: true,
      },
    ],
  },
];

const demoCustomers = [
  {
    name: "Aarav Sharma",
    phoneE164: "+15550001001",
    age: 24,
    gender: "MALE" as const,
    status: "NEW" as const,
    priority: "HIGH" as const,
  },
  {
    name: "Priya Mehta",
    phoneE164: "+15550001002",
    age: 28,
    gender: "FEMALE" as const,
    status: "INTERESTED" as const,
    priority: "MEDIUM" as const,
  },
  {
    name: "Rohan Patel",
    phoneE164: "+15550001003",
    age: 31,
    gender: "MALE" as const,
    status: "TRIAL_BOOKED" as const,
    priority: "HIGH" as const,
  },
];

async function main() {
  for (let gymIndex = 0; gymIndex < gyms.length; gymIndex++) {
    const gymData = gyms[gymIndex];

    const gym = await prisma.gym.upsert({
      where: { slug: gymData.slug },
      update: { name: gymData.name, status: "ACTIVE" },
      create: {
        name: gymData.name,
        slug: gymData.slug,
        status: "ACTIVE",
      },
    });

    console.log(`Seeding ${gym.name}...`);

    // Provision default owner login for demo gym
    const demoEmail = `owner@${gym.slug.replace("-", "")}.com`;
    const defaultPassword = `${gym.name.replace(/\s+/g, "")}Owner@2026!`;
    const passwordHash = await hashPassword(defaultPassword);

    await prisma.gymAccount.upsert({
      where: { gymId: gym.id },
      update: { email: demoEmail },
      create: {
        gymId: gym.id,
        email: demoEmail,
        passwordHash,
      },
    });

    const plans = [];

    for (const planData of gymData.plans) {
      const existingPlan = await prisma.membershipPlan.findFirst({
        where: {
          gymId: gym.id,
          name: planData.name,
        },
      });

      const plan = existingPlan
        ? await prisma.membershipPlan.update({
            where: { id: existingPlan.id },
            data: {
              description: planData.description ?? null,
              durationDays: planData.durationDays,
              durationLabel: planData.durationLabel ?? null,
              price: planData.price,
              offerPrice: planData.offerPrice ?? null,
              benefits: planData.benefits,
              trialOffer: planData.trialOffer ?? null,
              isActive: planData.isActive ?? true,
            },
          })
        : await prisma.membershipPlan.create({
            data: {
              gymId: gym.id,
              name: planData.name,
              description: planData.description ?? null,
              durationDays: planData.durationDays,
              durationLabel: planData.durationLabel ?? null,
              price: planData.price,
              offerPrice: planData.offerPrice ?? null,
              benefits: planData.benefits,
              trialOffer: planData.trialOffer ?? null,
              currency: "INR",
              isActive: planData.isActive ?? true,
            },
          });

      plans.push(plan);
    }

    for (let i = 0; i < demoCustomers.length; i++) {
      const customerData = demoCustomers[i];

      // Different fictional phone numbers for each demo gym.
      const phoneE164 = `+1555${String(gymIndex + 1).padStart(2, "0")}${String(i + 1).padStart(4, "0")}`;

      const customer = await prisma.customer.upsert({
        where: {
          gymId_phoneE164: {
            gymId: gym.id,
            phoneE164,
          },
        },
        update: {
          name: customerData.name,
          age: customerData.age,
          gender: customerData.gender,
        },
        create: {
          gymId: gym.id,
          phoneE164,
          name: customerData.name,
          age: customerData.age,
          gender: customerData.gender,
        },
      });

      await prisma.lead.upsert({
        where: { customerId: customer.id },
        update: {
          gymId: gym.id,
          status: customerData.status,
          calculatedPriority: customerData.priority,
        },
        create: {
          gymId: gym.id,
          customerId: customer.id,
          status: customerData.status,
          calculatedPriority: customerData.priority,
        },
      });

      if (i === 2) {
        const requestedFor = new Date("2026-11-02T10:00:00.000Z");

        const existingTrial = await prisma.trialRequest.findFirst({
          where: {
            gymId: gym.id,
            customerId: customer.id,
            requestedFor,
          },
        });

        if (!existingTrial) {
          const lead = await prisma.lead.findUniqueOrThrow({
            where: { customerId: customer.id },
          });

          await prisma.trialRequest.create({
            data: {
              gymId: gym.id,
              customerId: customer.id,
              leadId: lead.id,
              requestedFor,
              status: "PENDING",
              notes: "Demo trial request. Staff must confirm availability.",
            },
          });
        }
      }
    }

    console.log(`Seeded ${gym.name}: ${plans.length} plans and ${demoCustomers.length} customers.`);
  }

  console.log("Demo seeding completed successfully.");
}

main()
  .catch((error) => {
    console.error("Demo seeding failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
