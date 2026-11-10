import { runStepsWithSummary } from "./health-check";

function main() {
  const steps = [
    {
      label: "Format check (engineering/rules/types/config/UI splits)",
      cmd: "npm",
      args: ["run", "format:check"],
    },
    {
      label: "Architecture boundaries (--strict)",
      cmd: "npx",
      args: ["tsx", "scripts/engineering/architecture-check.ts", "--strict", "--quiet-allowlist"],
    },
    {
      label: "Code health & entropy check",
      cmd: "npx",
      args: ["tsx", "scripts/engineering/code-health.ts"],
    },
    {
      label: "Docs & env consistency check",
      cmd: "npx",
      args: ["tsx", "scripts/engineering/docs-check.ts"],
    },
    {
      label: "Test DB safety audit",
      cmd: "npx",
      args: ["tsx", "scripts/engineering/db-safety-check.ts"],
    },
    {
      label: "TypeScript check",
      cmd: "npx",
      args: ["tsc", "--noEmit"],
    },
    {
      label: "ESLint check",
      cmd: "npm",
      args: ["run", "lint"],
    },
    {
      label: "Prisma schema validate",
      cmd: "npx",
      args: ["prisma", "validate", "--config=prisma7.config.ts"],
    },
    {
      label: "Offline unit tests",
      cmd: "npx",
      args: ["tsx", "scripts/unit-tests.ts"],
    },
    {
      label: "Production dependency audit",
      cmd: "npm",
      args: ["audit", "--omit=dev"],
    },
    {
      label: "Production Next.js build",
      cmd: "npm",
      args: ["run", "build"],
    },
  ];

  const summary = runStepsWithSummary("GymFlow PR Readiness Gate", steps, "pr-readiness");
  if (!summary.passed) {
    console.error("PR READINESS: FAILED — fix failing gates before merging.");
    process.exit(1);
  }
  console.log(
    "PR READINESS: PASSED — branch satisfies all static, security, test, and build gates."
  );
}

main();
