import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

export type Layer = "TYPES" | "CONFIG" | "REPO" | "SERVICE" | "RUNTIME" | "UI";

const LAYER_RANK: Record<Layer, number> = {
  TYPES: 1,
  CONFIG: 2,
  REPO: 3,
  SERVICE: 4,
  RUNTIME: 5,
  UI: 6,
};

interface BoundaryViolation {
  file: string;
  specifier: string;
  rule: string;
  message: string;
  severity: "error" | "allowlisted";
}

interface ArchitectureReport {
  scannedFiles: number;
  cycles: string[][];
  violations: BoundaryViolation[];
  allowlistedCount: number;
  errors: BoundaryViolation[];
}

/**
 * Temporary allowlist for baseline architectural debt discovered in Stage 0 Audit.
 * Scheduled for complete removal in Stage 2B. Running with `--strict` fails even on these.
 */
const STAGE_2B_EXCEPTIONS: ReadonlyMap<string, string> = new Map([
  // Issue 1: Types layer importing generated Prisma client enums
  [
    "src/lib/conversation/types.ts -> @/generated/prisma/client",
    "Stage 2B: Move shared domain enums to src/types/ without Prisma coupling",
  ],
  // Issue 2: Server Pages importing activity-matcher directly
  [
    "src/app/clients/page.tsx -> @/lib/botsailor/activity-matcher",
    "Stage 2B: Extract canonical customer profile mapper to Service layer",
  ],
  [
    "src/app/leads/[leadId]/page.tsx -> @/lib/botsailor/activity-matcher",
    "Stage 2B: Extract canonical customer profile mapper to Service layer",
  ],
  // Issue 3: Client Components importing Prisma runtime types or Service types
  [
    "src/app/leads/[leadId]/LeadDetailClient.tsx -> @/generated/prisma/client",
    "Stage 2B: Use pure DTO/enum types from src/types/ in Client Components",
  ],
  [
    "src/app/trials/TrialsTable.tsx -> @/generated/prisma/client",
    "Stage 2B: Use pure DTO/enum types from src/types/ in Client Components",
  ],
  [
    "src/app/plans/PlansManager.tsx -> @/lib/plan-mutations",
    "Stage 2B: Move SerializedPlan DTO type to src/types/ out of Service module",
  ],
  // Issue 4: Client Component importing Server Action from redirected simulator route
  [
    "src/app/preview/WhatsAppPreviewClient.tsx -> @/app/simulator/actions",
    "Stage 2B: Move active preview actions to src/app/preview/actions.ts",
  ],
  // Issue 5: API webhook route directly importing Prisma client
  [
    "src/app/api/webhook/whatsapp/route.ts -> @/lib/prisma",
    "Stage 2B: Move WhatsApp integration lookup to Repo/Service function",
  ],
  // Issue 6: Next.js/React runtime globals inside src/lib/ instead of src/runtime/
  [
    "src/lib/cache/tenant-cache.ts -> next/cache",
    "Stage 2B: Move Next cache provider adapter to src/runtime/cache.ts",
  ],
  [
    "src/lib/gym-data.ts -> react",
    "Stage 2B: Move React request cache wrapper to src/runtime/ or pure view-model loader",
  ],
  [
    "src/lib/auth/cookies.ts -> next/headers",
    "Stage 2B: Move cookie binding adapter to src/runtime/auth-cookies.ts",
  ],
  [
    "src/lib/auth/guards.ts -> react",
    "Stage 2B: Move React request cache & Next navigation guards to src/runtime/auth-guards.ts",
  ],
  [
    "src/lib/auth/guards.ts -> next/navigation",
    "Stage 2B: Move React request cache & Next navigation guards to src/runtime/auth-guards.ts",
  ],
]);

function toPosix(p: string): string {
  return p.split(path.sep).join("/");
}

function walkSourceFiles(dir: string): string[] {
  const results: string[] = [];
  if (!fs.existsSync(dir)) return results;

  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const rel = toPosix(path.relative(process.cwd(), full));
    if (entry.isDirectory()) {
      if (rel === "src/generated" || rel.startsWith("src/generated/")) continue;
      results.push(...walkSourceFiles(full));
    } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith(".d.ts")) {
      results.push(full);
    }
  }
  return results;
}

export function classifyLayer(relPosixPath: string): Layer {
  if (
    relPosixPath.startsWith("src/types/") ||
    /^src\/lib\/[^/]+\/types\.ts$/.test(relPosixPath) ||
    relPosixPath === "src/lib/chatbot-schema.ts"
  ) {
    return "TYPES";
  }

  if (relPosixPath.startsWith("src/config/") || relPosixPath === "src/lib/whatsapp/config.ts") {
    return "CONFIG";
  }

  if (relPosixPath.startsWith("src/repo/") || relPosixPath === "src/lib/prisma.ts") {
    return "REPO";
  }

  if (
    relPosixPath.startsWith("src/service/") ||
    relPosixPath.startsWith("src/lib/botsailor/") ||
    relPosixPath.startsWith("src/lib/conversation/") ||
    relPosixPath.startsWith("src/lib/whatsapp/") ||
    relPosixPath.startsWith("src/lib/auth/") ||
    relPosixPath.startsWith("src/lib/cache/") ||
    [
      "src/lib/gym-data.ts",
      "src/lib/lead-mutations.ts",
      "src/lib/plan-mutations.ts",
      "src/lib/chatbot-config.ts",
    ].includes(relPosixPath)
  ) {
    return "SERVICE";
  }

  if (
    relPosixPath.startsWith("src/runtime/") ||
    relPosixPath.startsWith("src/app/api/") ||
    relPosixPath === "src/proxy.ts" ||
    /\/actions\.ts$/.test(relPosixPath)
  ) {
    return "RUNTIME";
  }

  if (
    relPosixPath.startsWith("src/components/") ||
    relPosixPath.startsWith("src/hooks/") ||
    relPosixPath.startsWith("src/app/") ||
    ["src/lib/utils.ts", "src/lib/priority.ts", "src/lib/lead-status.ts"].includes(relPosixPath)
  ) {
    return "UI";
  }

  return "SERVICE";
}

interface ParsedImport {
  specifier: string;
  isTypeOnly: boolean;
}

function extractImportsAndClientFlag(
  filePath: string,
  content: string
): {
  imports: ParsedImport[];
  isClientComponent: boolean;
} {
  const kind = filePath.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sourceFile = ts.createSourceFile(filePath, content, ts.ScriptTarget.Latest, true, kind);
  const imports: ParsedImport[] = [];
  let isClientComponent = false;

  for (let i = 0; i < sourceFile.statements.length; i++) {
    const stmt = sourceFile.statements[i];
    if (
      i === 0 &&
      ts.isExpressionStatement(stmt) &&
      ts.isStringLiteral(stmt.expression) &&
      stmt.expression.text === "use client"
    ) {
      isClientComponent = true;
    }

    if (ts.isImportDeclaration(stmt) && ts.isStringLiteral(stmt.moduleSpecifier)) {
      const isTypeOnly = Boolean(stmt.importClause?.isTypeOnly);
      imports.push({ specifier: stmt.moduleSpecifier.text, isTypeOnly });
    } else if (
      ts.isExportDeclaration(stmt) &&
      stmt.moduleSpecifier &&
      ts.isStringLiteral(stmt.moduleSpecifier)
    ) {
      imports.push({ specifier: stmt.moduleSpecifier.text, isTypeOnly: stmt.isTypeOnly });
    }
  }

  return { imports, isClientComponent };
}

function resolveLocalImport(
  rootDir: string,
  importerAbs: string,
  specifier: string
): string | null {
  let basePath: string | null = null;
  if (specifier.startsWith("@/")) {
    basePath = path.join(rootDir, "src", specifier.slice(2));
  } else if (specifier.startsWith("./") || specifier.startsWith("../")) {
    basePath = path.resolve(path.dirname(importerAbs), specifier);
  } else {
    return null;
  }

  const candidates = [
    basePath,
    `${basePath}.ts`,
    `${basePath}.tsx`,
    path.join(basePath, "index.ts"),
    path.join(basePath, "index.tsx"),
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return toPosix(path.relative(rootDir, candidate));
    }
  }
  return null;
}

function findCycles(graph: Map<string, string[]>): string[][] {
  const state = new Map<string, 0 | 1 | 2>(); // 0=unvisited, 1=visiting, 2=done
  const stack: string[] = [];
  const cycles: string[][] = [];
  const seenSignatures = new Set<string>();

  function dfs(node: string) {
    state.set(node, 1);
    stack.push(node);

    for (const neighbor of graph.get(node) ?? []) {
      const neighborState = state.get(neighbor) ?? 0;
      if (neighborState === 1) {
        const idx = stack.indexOf(neighbor);
        const rawCycle = [...stack.slice(idx), neighbor];
        const minNode = [...rawCycle.slice(0, -1)].sort()[0];
        const rotIdx = rawCycle.indexOf(minNode);
        const normalized = [...rawCycle.slice(rotIdx, -1), ...rawCycle.slice(0, rotIdx), minNode];
        const sig = normalized.join(" -> ");
        if (!seenSignatures.has(sig)) {
          seenSignatures.add(sig);
          cycles.push(normalized);
        }
      } else if (neighborState === 0) {
        dfs(neighbor);
      }
    }

    stack.pop();
    state.set(node, 2);
  }

  for (const node of [...graph.keys()].sort()) {
    if ((state.get(node) ?? 0) === 0) {
      dfs(node);
    }
  }

  return cycles;
}

export function runArchitectureCheck(options: { strict?: boolean } = {}): ArchitectureReport {
  const rootDir = process.cwd();
  const srcDir = path.join(rootDir, "src");
  const absFiles = walkSourceFiles(srcDir);

  const violations: BoundaryViolation[] = [];
  const runtimeGraph = new Map<string, string[]>();

  for (const absFile of absFiles) {
    const relFile = toPosix(path.relative(rootDir, absFile));
    const sourceLayer = classifyLayer(relFile);
    const content = fs.readFileSync(absFile, "utf8");
    const { imports, isClientComponent } = extractImportsAndClientFlag(absFile, content);

    const neighbors: string[] = [];

    for (const { specifier, isTypeOnly } of imports) {
      const exceptionKey = `${relFile} -> ${specifier}`;
      const isAllowlisted = !options.strict && STAGE_2B_EXCEPTIONS.has(exceptionKey);
      const severity: "error" | "allowlisted" = isAllowlisted ? "allowlisted" : "error";

      const resolvedRel = resolveLocalImport(rootDir, absFile, specifier);
      if (resolvedRel) {
        if (!isTypeOnly && !resolvedRel.startsWith("src/generated/")) {
          neighbors.push(resolvedRel);
        }

        if (resolvedRel.startsWith("src/generated/prisma")) {
          if (sourceLayer === "TYPES" || sourceLayer === "CONFIG") {
            violations.push({
              file: relFile,
              specifier,
              rule: "FRAMEWORK_ISOLATION",
              message: `${sourceLayer} module must not import generated Prisma client.`,
              severity,
            });
          } else if (isClientComponent) {
            violations.push({
              file: relFile,
              specifier,
              rule: "CLIENT_BOUNDARY",
              message: "Client component must not import @/generated/prisma/*.",
              severity,
            });
          }
          continue;
        }

        const targetLayer = classifyLayer(resolvedRel);
        if (LAYER_RANK[targetLayer] > LAYER_RANK[sourceLayer]) {
          violations.push({
            file: relFile,
            specifier,
            rule: "LAYER_DEPENDENCY",
            message: `${sourceLayer} (${relFile}) cannot depend on higher layer ${targetLayer} (${resolvedRel}).`,
            severity,
          });
        }

        const deprecatedTargets = ["src/app/simulator/", "src/app/leads/LeadsTable.tsx"];
        if (
          deprecatedTargets.some(
            (prefix) => resolvedRel.startsWith(prefix) && !relFile.startsWith(prefix)
          )
        ) {
          violations.push({
            file: relFile,
            specifier,
            rule: "DEPRECATED_ROUTE_IMPORT",
            message: `Cannot import deprecated or redirected route module ${resolvedRel}.`,
            severity,
          });
        }

        if (isClientComponent) {
          const forbiddenClientLayers: Layer[] = ["REPO", "SERVICE"];
          if (forbiddenClientLayers.includes(targetLayer)) {
            violations.push({
              file: relFile,
              specifier,
              rule: "CLIENT_BOUNDARY",
              message: `Client component cannot import ${targetLayer} module ${resolvedRel}.`,
              severity,
            });
          }
          if (
            targetLayer === "RUNTIME" &&
            !resolvedRel.endsWith("/actions.ts") &&
            !resolvedRel.startsWith("src/runtime/actions/")
          ) {
            violations.push({
              file: relFile,
              specifier,
              rule: "CLIENT_RUNTIME_BOUNDARY",
              message: `Client component can only call Runtime Server Actions, not import ${resolvedRel}.`,
              severity,
            });
          }
        }

        if (
          (relFile.startsWith("src/app/api/") || /\/page\.tsx$/.test(relFile)) &&
          resolvedRel === "src/lib/prisma.ts"
        ) {
          violations.push({
            file: relFile,
            specifier,
            rule: "NO_DIRECT_PRISMA_IN_HTTP_OR_UI",
            message: "Routes and Pages must delegate database access to Repo/Service modules.",
            severity,
          });
        }

        if (
          /\/page\.tsx$/.test(relFile) &&
          resolvedRel === "src/lib/botsailor/activity-matcher.ts"
        ) {
          violations.push({
            file: relFile,
            specifier,
            rule: "NO_DOMAIN_PARSING_IN_PAGE",
            message: "Server Pages must not execute raw BotSailor activity matching directly.",
            severity,
          });
        }
      } else {
        // External package rules
        if (
          ["TYPES", "CONFIG", "REPO", "SERVICE"].includes(sourceLayer) &&
          (specifier === "react" || specifier.startsWith("next/") || specifier === "next")
        ) {
          violations.push({
            file: relFile,
            specifier,
            rule: "FRAMEWORK_ISOLATION",
            message: `${sourceLayer} module must stay decoupled from framework package '${specifier}'.`,
            severity,
          });
        }

        if (
          sourceLayer === "TYPES" &&
          (specifier.startsWith("@prisma/") ||
            specifier === "pg" ||
            specifier.startsWith("@neondatabase/"))
        ) {
          violations.push({
            file: relFile,
            specifier,
            rule: "TYPES_PURITY",
            message: `TYPES module must not import runtime database dependency '${specifier}'.`,
            severity,
          });
        }
      }
    }

    runtimeGraph.set(relFile, neighbors);
  }

  const cycles = findCycles(runtimeGraph);
  const errors = violations.filter((v) => v.severity === "error");
  const allowlistedCount = violations.length - errors.length;

  return {
    scannedFiles: absFiles.length,
    cycles,
    violations,
    allowlistedCount,
    errors,
  };
}

function main() {
  const args = new Set(process.argv.slice(2));
  const strict = args.has("--strict");
  const json = args.has("--json");

  const report = runArchitectureCheck({ strict });

  if (json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(
      `[architecture-check] Scanned ${report.scannedFiles} source files | Cycles: ${report.cycles.length} | Errors: ${report.errors.length} | Stage 2B allowlisted: ${report.allowlistedCount}`
    );

    if (report.cycles.length > 0) {
      console.error("\nCircular dependencies detected:");
      for (const cycle of report.cycles) {
        console.error(`  - ${cycle.join(" -> ")}`);
      }
    }

    if (report.errors.length > 0) {
      console.error("\nArchitectural boundary errors:");
      for (const err of report.errors) {
        console.error(`  [${err.rule}] ${err.file} imports '${err.specifier}': ${err.message}`);
      }
    }

    if (report.allowlistedCount > 0 && !args.has("--quiet-allowlist")) {
      console.log("\nTracked Stage 2B exceptions remaining:");
      for (const item of report.violations.filter((v) => v.severity === "allowlisted")) {
        const note = STAGE_2B_EXCEPTIONS.get(`${item.file} -> ${item.specifier}`) || "";
        console.log(`  [~] ${item.file} -> ${item.specifier} (${note})`);
      }
    }
  }

  if (report.cycles.length > 0 || report.errors.length > 0) {
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}
