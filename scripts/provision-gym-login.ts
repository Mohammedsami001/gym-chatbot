import "dotenv/config";
import { prisma } from "../src/lib/prisma";
import { hashPassword } from "../src/lib/auth/password";

/**
 * Company CLI tool to provision or reset a gym owner's dashboard login credentials.
 * Usage:
 *   npx tsx scripts/provision-gym-login.ts --slug apex-fitness --email owner@apexfitness.com --password SecurePassword123!
 */
async function main() {
  const args = process.argv.slice(2);
  let slug = "";
  let email = "";
  let password = "";

  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--slug" && args[i + 1]) {
      slug = args[i + 1];
      i++;
    } else if (args[i] === "--email" && args[i + 1]) {
      email = args[i + 1];
      i++;
    } else if (args[i] === "--password" && args[i + 1]) {
      password = args[i + 1];
      i++;
    }
  }

  if (!slug || !email || !password) {
    console.error(
      "Error: Missing required arguments.\nUsage:\n  npx tsx scripts/provision-gym-login.ts --slug <slug> --email <email> --password <password>"
    );
    process.exit(1);
  }

  if (password.length < 8) {
    console.error("Error: Password must be at least 8 characters long.");
    process.exit(1);
  }

  const gym = await prisma.gym.findUnique({
    where: { slug },
  });

  if (!gym) {
    console.error(`Error: Gym with slug '${slug}' not found in database.`);
    process.exit(1);
  }

  const passwordHash = await hashPassword(password);
  const normalizedEmail = email.trim().toLowerCase();

  const account = await prisma.gymAccount.upsert({
    where: { gymId: gym.id },
    create: {
      gymId: gym.id,
      email: normalizedEmail,
      passwordHash,
    },
    update: {
      email: normalizedEmail,
      passwordHash,
      failedLoginAttempts: 0,
      lockedUntil: null,
    },
  });

  console.log(`\n==========================================================`);
  console.log(`✓ Successfully provisioned dashboard login for ${gym.name}`);
  console.log(`  Gym ID:       ${gym.id}`);
  console.log(`  Gym Slug:     ${gym.slug}`);
  console.log(`  Account ID:   ${account.id}`);
  console.log(`  Login Email:  ${account.email}`);
  console.log(`  Password:     [SECURELY HASHED WITH SCRYPT]`);
  console.log(`==========================================================\n`);
}

main()
  .catch((err) => {
    console.error("Failed to provision gym login:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
