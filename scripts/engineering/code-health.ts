import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const ROOT = process.cwd();
const SRC_DIR = path.join(ROOT, "src");

const MAX_WARN_LINES = 500;
const MAX_ERROR_LINES = 800;

const NEXT_ENTRYPOINT_FILES = new Set([
  "page.tsx",
  "page.ts",
  "layout.tsx",
  "layout.ts",
  "loading.tsx",
  "error.tsx",
  "global-error.tsx",
  "not-found.tsx",
  "route.ts",
  "template.tsx",
  "default.tsx",
  "robots.ts",
  "sitemap.ts",
  "proxy.ts",
  "middleware.ts",
]);

const RUNTIME_REQUIRED_DEPS = new Set(["next", "react", "react-dom", "@prisma/client", "pg"]);

const TRACKED_DUPLICATE_HELPERS = new Set([
  "parseAgeFromText",
  "parseGender",
  "normalizePhoneToE164",
  "sanitizeCustomerName",
  "resolveTrialDateTime",
  "formatDateTime",
  "formatCurrency",
  "invalidateGymCache",
  "ensureSafeTestDatabase",
]);

function walkFiles(dir: string, exts: string[]): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === ".next" || entry.name === "generated") {
        continue;
      }
      results.push(...walkFiles(full, exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      results.push(full);
    }
  }
  return results;
}

function toRel(absPath: string): string {
  return path.relative(ROOT, absPath).split(path.sep).join("/");
}

function collectSpecifiers(
  filePath: string,
  content: string
): {
  moduleSpecifiers: string[];
  exportedDeclarations: string[];
  hasReExportsOnly: boolean;
} {
  const sourceFile = ts.createSourceFile(
    filePath,
    content,
    ts.ScriptTarget.Latest,
    true,
    filePath.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  );

  const moduleSpecifiers: string[] = [];
  const exportedDeclarations: string[] = [];
  let nonExportOrLocalStatementCount = 0;

  function visit(node: ts.Node): void {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      moduleSpecifiers.push(node.moduleSpecifier.text);
    } else if (ts.isExportDeclaration(node)) {
      if (node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
        moduleSpecifiers.push(node.moduleSpecifier.text);
      }
    } else if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(node.expression) && node.expression.text === "require")) &&
      node.arguments.length === 1 &&
      ts.isStringLiteral(node.arguments[0])
    ) {
      moduleSpecifiers.push(node.arguments[0].text);
    }

    if (node.parent === sourceFile) {
      const modifiers = ts.canHaveModifiers(node) ? ts.getModifiers(node) : undefined;
      const isExported = modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
      if (ts.isFunctionDeclaration(node) && node.name && isExported) {
        exportedDeclarations.push(node.name.text);
        nonExportOrLocalStatementCount++;
      } else if (ts.isVariableStatement(node) && isExported) {
        for (const decl of node.declarationList.declarations) {
          if (ts.isIdentifier(decl.name)) {
            exportedDeclarations.push(decl.name.text);
          }
        }
        nonExportOrLocalStatementCount++;
      } else if (!ts.isImportDeclaration(node) && !ts.isExportDeclaration(node)) {
        nonExportOrLocalStatementCount++;
      }
    }

    ts.forEachChild(node, visit);
  }

  visit(sourceFile);

  return {
    moduleSpecifiers,
    exportedDeclarations,
    hasReExportsOnly: nonExportOrLocalStatementCount === 0,
  };
}

function resolveInternalImport(fromFile: string, specifier: string): string | null {
  let base: string | null = null;
  if (specifier.startsWith("@/")) {
    base = path.join(SRC_DIR, specifier.slice(2));
  } else if (specifier.startsWith(".")) {
    base = path.resolve(path.dirname(fromFile), specifier);
  } else {
    return null;
  }

  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.js`,
    path.join(base, "index.ts"),
    path.join(base, "index.tsx"),
  ];

  for (const cand of candidates) {
    if (fs.existsSync(cand) && fs.statSync(cand).isFile()) {
      return path.normalize(cand);
    }
  }
  return null;
}

function extractPackageRoot(specifier: string): string | null {
  if (specifier.startsWith(".") || specifier.startsWith("@/") || specifier.startsWith("node:")) {
    return null;
  }
  if (specifier.startsWith("@")) {
    const parts = specifier.split("/");
    return parts.length >= 2 ? `${parts[0]}/${parts[1]}` : specifier;
  }
  return specifier.split("/")[0] || null;
}

function isEntrypoint(relPath: string): boolean {
  const fileName = path.basename(relPath);
  if (NEXT_ENTRYPOINT_FILES.has(fileName)) return true;
  if (relPath.startsWith("src/types/")) return false;
  return false;
}

function main(): void {
  const strictDeps = process.argv.includes("--strict-deps");
  const srcFiles = walkFiles(SRC_DIR, [".ts", ".tsx"]);
  const scriptFiles = walkFiles(path.join(ROOT, "scripts"), [".ts"]);
  const prismaFiles = walkFiles(path.join(ROOT, "prisma"), [".ts"]);
  const rootConfigFiles = [
    "next.config.ts",
    "next.config.mjs",
    "next.config.js",
    "prisma7.config.ts",
    "eslint.config.mjs",
  ]
    .map((f) => path.join(ROOT, f))
    .filter((f) => fs.existsSync(f));

  const cssFiles = walkFiles(SRC_DIR, [".css"]);

  const incomingRefs = new Map<string, number>();
  for (const f of srcFiles) {
    incomingRefs.set(path.normalize(f), 0);
  }

  const usedPackages = new Set<string>(RUNTIME_REQUIRED_DEPS);
  const helperDeclarations = new Map<string, string[]>();
  const errors: string[] = [];
  const warnings: string[] = [];

  for (const absFile of [...srcFiles, ...scriptFiles, ...prismaFiles, ...rootConfigFiles]) {
    const content = fs.readFileSync(absFile, "utf8");
    const rel = toRel(absFile);
    const { moduleSpecifiers, exportedDeclarations, hasReExportsOnly } = collectSpecifiers(
      absFile,
      content
    );

    // 1. Check line budgets for src/
    if (rel.startsWith("src/")) {
      const lineCount = content.split(/\r?\n/).length;
      const isUiKit = rel.startsWith("src/components/ui/");
      if (lineCount > MAX_ERROR_LINES) {
        errors.push(`[OVERSIZED] ${rel} has ${lineCount} lines (critical max: ${MAX_ERROR_LINES})`);
      } else if (lineCount > MAX_WARN_LINES && !isUiKit) {
        warnings.push(`[LARGE_FILE] ${rel} has ${lineCount} lines (target <= ${MAX_WARN_LINES})`);
      }

      // 2. Duplicate key helper detection (non-barrel files only)
      if (!hasReExportsOnly) {
        for (const name of exportedDeclarations) {
          if (TRACKED_DUPLICATE_HELPERS.has(name)) {
            const list = helperDeclarations.get(name) ?? [];
            list.push(rel);
            helperDeclarations.set(name, list);
          }
        }
      }
    }

    // 3. Track internal references & external packages
    for (const spec of moduleSpecifiers) {
      const pkg = extractPackageRoot(spec);
      if (pkg) usedPackages.add(pkg);

      const resolved = resolveInternalImport(absFile, spec);
      if (resolved && incomingRefs.has(resolved)) {
        incomingRefs.set(resolved, (incomingRefs.get(resolved) ?? 0) + 1);
      }
    }
  }

  // Scan CSS @import statements for CSS packages (e.g. tw-animate-css)
  for (const cssFile of cssFiles) {
    const css = fs.readFileSync(cssFile, "utf8");
    const importRegex = /@import\s+["']([^"']+)["']/g;
    let match: RegExpExecArray | null;
    while ((match = importRegex.exec(css)) !== null) {
      const pkg = extractPackageRoot(match[1]);
      if (pkg) usedPackages.add(pkg);
    }
  }

  // Duplicate domain helpers error
  for (const [name, files] of helperDeclarations.entries()) {
    if (files.length > 1) {
      errors.push(`[DUPLICATE_HELPER] '${name}' declared in multiple files: ${files.join(", ")}`);
    }
  }

  // Dead files check
  const deadUiPrimitives: string[] = [];
  for (const [normPath, refs] of incomingRefs.entries()) {
    if (refs > 0) continue;
    const rel = toRel(normPath);
    if (isEntrypoint(rel)) continue;
    if (rel.startsWith("src/components/ui/")) {
      deadUiPrimitives.push(rel);
      continue;
    }
    errors.push(
      `[DEAD_FILE] ${rel} has 0 incoming static imports across src/, scripts/, and prisma/`
    );
  }

  if (deadUiPrimitives.length > 0) {
    warnings.push(
      `[UNUSED_UI_PRIMITIVES] ${deadUiPrimitives.length} shadcn/ui primitive(s) unused: ${deadUiPrimitives.join(", ")}`
    );
  }

  // Unused dependencies check
  const pkgJson = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")) as {
    dependencies?: Record<string, string>;
  };
  for (const dep of Object.keys(pkgJson.dependencies ?? {})) {
    if (!usedPackages.has(dep)) {
      const msg = `[UNUSED_DEP] package.json dependency '${dep}' has no static import in src/, scripts/, prisma/, CSS, or config`;
      if (strictDeps) {
        errors.push(msg);
      } else {
        warnings.push(msg);
      }
    }
  }

  console.log("=== GymFlow Code Health Report ===");
  console.log(
    `Scanned: ${srcFiles.length} src files | ${scriptFiles.length} scripts | ${Object.keys(pkgJson.dependencies ?? {}).length} dependencies`
  );
  console.log(`Errors: ${errors.length} | Warnings: ${warnings.length}`);

  if (warnings.length > 0) {
    console.log("\nWarnings:");
    for (const w of warnings) {
      console.log(`  - ${w}`);
    }
  }

  if (errors.length > 0) {
    console.error("\nErrors:");
    for (const e of errors) {
      console.error(`  - ${e}`);
    }
    process.exit(1);
  }

  console.log("\n[PASS] Code health checks passed with 0 critical entropy errors.");
}

main();
