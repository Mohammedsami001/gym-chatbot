import fs from "node:fs";
import path from "node:path";

interface SafetyAuditResult {
  checkedScripts: number;
  failures: string[];
}

function walkTestScripts(scriptsDir: string): string[] {
  if (!fs.existsSync(scriptsDir)) return [];
  return fs
    .readdirSync(scriptsDir)
    .filter((name) => /^test-.*\.ts$/.test(name) && name !== "test-db-safety.ts")
    .sort()
    .map((name) => path.join(scriptsDir, name));
}

export function runDbSafetyAudit(): SafetyAuditResult {
  const rootDir = process.cwd();
  const scriptsDir = path.join(rootDir, "scripts");
  const files = walkTestScripts(scriptsDir);
  const failures: string[] = [];

  for (const absPath of files) {
    const rel = path.relative(rootDir, absPath).split(path.sep).join("/");
    const content = fs.readFileSync(absPath, "utf8");

    if (rel === "scripts/test-deployed-botsailor.ts") {
      if (content.includes('DEFAULT_ENDPOINT = "https://')) {
        failures.push(`${rel}: must default targetUrl to localhost, not a remote/production URL.`);
      }
      if (!content.includes("--allow-remote-target")) {
        failures.push(
          `${rel}: must require explicit --allow-remote-target flag for non-local URLs.`
        );
      }
      if (!content.includes("ensureSafeTestDatabase")) {
        failures.push(`${rel}: must call ensureSafeTestDatabase() before cleanup operations.`);
      }
      continue;
    }

    const importGuardIdx = content.search(
      /import\s+\{[^}]*ensureSafeTestDatabase[^}]*\}\s+from\s+["']\.\/test-db-safety["']/
    );
    const callGuardIdx = content.search(/\bensureSafeTestDatabase\s*\(\s*\)/);
    const prismaImportMatch = /^import\b[^\n]*from\s+["'][^"']*src\/lib\/prisma["']/m.exec(content);
    const prismaImportIdx = prismaImportMatch ? prismaImportMatch.index : -1;

    if (importGuardIdx === -1 || callGuardIdx === -1) {
      failures.push(`${rel}: missing ensureSafeTestDatabase() guard from ./test-db-safety.`);
      continue;
    }

    if (prismaImportIdx !== -1 && callGuardIdx > prismaImportIdx) {
      failures.push(
        `${rel}: ensureSafeTestDatabase() must execute BEFORE importing src/lib/prisma so TEST_DATABASE_URL takes effect.`
      );
    }
  }

  return {
    checkedScripts: files.length,
    failures,
  };
}

function main() {
  const result = runDbSafetyAudit();
  console.log(
    `[db-safety-check] Audited ${result.checkedScripts} test script(s) | Violations: ${result.failures.length}`
  );
  if (result.failures.length > 0) {
    for (const msg of result.failures) {
      console.error(`  - ${msg}`);
    }
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}
