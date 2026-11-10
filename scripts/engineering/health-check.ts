import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

interface CheckStep {
  label: string;
  cmd: string;
  args: string[];
}

export interface StepResult {
  label: string;
  passed: boolean;
  durationMs: number;
  output: string;
}

export function runStepsWithSummary(
  title: string,
  steps: CheckStep[],
  logPrefix: string
): { passed: boolean; results: StepResult[]; logFile: string } {
  const results: StepResult[] = [];
  const logLines: string[] = [`=== ${title} (${new Date().toISOString()}) ===\n`];
  let allPassed = true;

  for (const step of steps) {
    const start = Date.now();
    const res = spawnSync(step.cmd, step.args, {
      encoding: "utf8",
      shell: process.platform === "win32",
      env: process.env,
    });
    const durationMs = Date.now() - start;
    const output = `${res.stdout ?? ""}\n${res.stderr ?? ""}`.trim();
    const passed = res.status === 0;
    if (!passed) allPassed = false;

    results.push({ label: step.label, passed, durationMs, output });
    logLines.push(
      `--- [${passed ? "PASS" : "FAIL"}] ${step.label} (${durationMs}ms) ---\n${output}\n`
    );
  }

  const logDir = path.join(process.cwd(), ".harness-logs");
  fs.mkdirSync(logDir, { recursive: true });
  const logFile = path.join(logDir, `${logPrefix}-${Date.now()}.log`);
  fs.writeFileSync(logFile, logLines.join("\n"), "utf8");

  console.log(`\n=== ${title} ===`);
  for (const r of results) {
    const mark = r.passed ? "PASS" : "FAIL";
    console.log(`  [${mark}] ${r.label.padEnd(32)} (${(r.durationMs / 1000).toFixed(2)}s)`);
    if (!r.passed && r.output) {
      const tail = r.output.split(/\r?\n/).slice(-15).join("\n");
      console.error(`    Output tail:\n${tail}\n`);
    }
  }
  console.log(`Detailed log saved to: ${path.relative(process.cwd(), logFile)}\n`);

  return { passed: allPassed, results, logFile };
}

function main() {
  const steps: CheckStep[] = [
    {
      label: "Architecture boundaries",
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
  ];

  const summary = runStepsWithSummary("GymFlow Harness Health Check", steps, "health-check");
  if (!summary.passed) {
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}
