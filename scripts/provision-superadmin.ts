import "dotenv/config";
import { prisma } from "../src/lib/prisma";
import { hashPassword } from "../src/lib/auth/password";

async function main() {
  const email = (process.env.SUPERADMIN_EMAIL || "admin@gymflow.com").trim().toLowerCase();
  const password = process.env.SUPERADMIN_PASSWORD || "SuperAdminGymFlow2026!";
  const name = process.env.SUPERADMIN_NAME || "Platform Administrator";

  console.log(`\n==========================================================`);
  console.log(`Provisioning GymFlow Super Admin Account`);
  console.log(`Email:    ${email}`);
  console.log(`Name:     ${name}`);
  console.log(`Role:     SUPERADMIN`);
  console.log(`==========================================================\n`);

  const passwordHash = await hashPassword(password);

  const account = await prisma.gymAccount.upsert({
    where: { email },
    create: {
      email,
      name,
      passwordHash,
      role: "SUPERADMIN",
      status: "ACTIVE",
      gymId: null,
    },
    update: {
      name,
      passwordHash,
      role: "SUPERADMIN",
      status: "ACTIVE",
      failedLoginAttempts: 0,
      lockedUntil: null,
    },
  });

  console.log(`✓ Super Admin account successfully provisioned:`);
  console.log(`  Account ID: ${account.id}`);
  console.log(`  Email:      ${account.email}`);
  console.log(`  Role:       ${account.role}`);
  console.log(`  Status:     ${account.status}`);
  console.log(`\nYou can now log in at /admin/login\n`);
}

main()
  .catch((err) => {
    console.error("Failed to provision Super Admin account:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

