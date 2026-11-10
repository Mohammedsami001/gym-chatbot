import { runStepsWithSummary } from "./health-check";

function main() {
  const steps = [
    {
      label: "Format check (engineering/rules/types/config)",
      cmd: "npx",
      args: [
        "prettier",
        "--check",
        "eslint.config.mjs",
        "scripts/unit-tests.ts",
        "scripts/backfill-activity-sync.ts",
        "scripts/engineering/*.ts",
        "src/types/*.ts",
        "src/config/*.ts",
        "src/repo/*.ts",
        "src/service/**/*.ts",
        "src/runtime/**/*.ts",
        "src/lib/ui-formatters.ts",
      ],
    },
    {
      label: "Architecture boundaries (--strict)",
      cmd: "npx",
      args: ["tsx", "scripts/engineering/architecture-check.ts", "--strict", "--quiet-allowlist"],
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
