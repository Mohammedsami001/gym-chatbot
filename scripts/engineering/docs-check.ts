import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const ALLOWED_FEATURE_STATUSES = new Set([
  "planned",
  "in_progress",
  "implemented",
  "verified",
  "blocked",
]);

const RUNTIME_ENV_EXEMPTIONS = new Set([
  "NODE_ENV",
  "VERCEL",
  "VERCEL_ENV",
  "VERCEL_URL",
  "NEXT_RUNTIME",
]);

function walkMarkdown(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const files: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkMarkdown(full));
    } else if (entry.name.endsWith(".md")) {
      files.push(full);
    }
  }
  return files;
}

function walkTs(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const files: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "generated" || entry.name === "node_modules") continue;
      files.push(...walkTs(full));
    } else if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) {
      files.push(full);
    }
  }
  return files;
}

function stripFencesAndInlineCode(markdown: string): string {
  const withoutFenced = markdown.replace(/```[\s\S]*?```/g, "");
  return withoutFenced.replace(/`[^`\n]+`/g, "");
}

function parseEnvExampleKeys(envExamplePath: string): Set<string> {
  const keys = new Set<string>();
  const content = fs.readFileSync(envExamplePath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const match = rawLine.trim().match(/^#?\s*([A-Z][A-Z0-9_]+)\s*=/);
    if (match) {
      keys.add(match[1]);
    }
  }
  return keys;
}

function toRel(absPath: string): string {
  return path.relative(ROOT, absPath).split(path.sep).join("/");
}

function main(): void {
  const errors: string[] = [];
  const warnings: string[] = [];

  // 1. Validate AGENTS.md
  const agentsPath = path.join(ROOT, "AGENTS.md");
  if (!fs.existsSync(agentsPath)) {
    errors.push("[AGENTS_MISSING] Root AGENTS.md does not exist.");
  } else {
    const agentsContent = fs.readFileSync(agentsPath, "utf8");
    const lineCount = agentsContent.split(/\r?\n/).length;
    if (lineCount > 120) {
      errors.push(`[AGENTS_TOO_LONG] AGENTS.md is ${lineCount} lines (max: 120 lines).`);
    } else if (lineCount > 105) {
      warnings.push(`[AGENTS_LONG] AGENTS.md is ${lineCount} lines (target ~<=105 lines).`);
    }
    if (
      !agentsContent.includes("<!-- BEGIN:nextjs-agent-rules -->") ||
      !agentsContent.includes("<!-- END:nextjs-agent-rules -->")
    ) {
      errors.push(
        "[AGENTS_NEXTJS_MARKER] Missing Next.js generated rules marker block in AGENTS.md."
      );
    }
  }

  // 2. Validate Markdown links & non-empty docs
  const mdFiles = [
    path.join(ROOT, "AGENTS.md"),
    path.join(ROOT, "agent-progress.md"),
    path.join(ROOT, "README.md"),
    ...walkMarkdown(path.join(ROOT, "docs")),
    ...walkMarkdown(path.join(ROOT, ".agents", "rules")),
    ...walkMarkdown(path.join(ROOT, ".agents", "skills")).filter((f) => f.endsWith("SKILL.md")),
  ].filter((f) => fs.existsSync(f));

  const linkRegex = /(?<!!)\[([^\]]*)\]\(([^)\s]+)\)/g;
  let linkCount = 0;

  for (const absMd of mdFiles) {
    const raw = fs.readFileSync(absMd, "utf8");
    const relMd = toRel(absMd);
    if (raw.trim().length < 50) {
      errors.push(`[EMPTY_DOC] ${relMd} appears empty or too short (< 50 chars).`);
      continue;
    }

    const clean = stripFencesAndInlineCode(raw);
    let match: RegExpExecArray | null;
    while ((match = linkRegex.exec(clean)) !== null) {
      const target = match[2];
      if (
        target.startsWith("http://") ||
        target.startsWith("https://") ||
        target.startsWith("mailto:") ||
        target.startsWith("file://") ||
        target.startsWith("conversation://") ||
        target.startsWith("#") ||
        target.startsWith("<")
      ) {
        continue;
      }

      linkCount++;
      const [filePart] = target.split("#");
      if (!filePart) continue;
      const resolved = filePart.startsWith("/")
        ? path.join(ROOT, filePart.slice(1))
        : path.resolve(path.dirname(absMd), filePart);
      if (!fs.existsSync(resolved)) {
        errors.push(`[BROKEN_LINK] ${relMd} links to missing target '${target}'`);
      }
    }
  }

  // 3. Validate feature_list.json
  const featureListPath = path.join(ROOT, "feature_list.json");
  if (!fs.existsSync(featureListPath)) {
    errors.push("[FEATURE_LIST_MISSING] feature_list.json does not exist.");
  } else {
    try {
      const parsed = JSON.parse(fs.readFileSync(featureListPath, "utf8")) as {
        schemaVersion?: string;
        lastUpdated?: string;
        features?: Array<{
          id?: string;
          status?: string;
          docs?: string[];
          tests?: string[];
        }>;
      };
      const features = Array.isArray(parsed.features) ? parsed.features : [];
      if (features.length === 0) {
        errors.push("[FEATURE_LIST_EMPTY] feature_list.json has no features entries.");
      }

      const seenIds = new Set<string>();
      for (const feat of features) {
        if (!feat.id) {
          errors.push("[FEATURE_NO_ID] Feature entry missing id.");
          continue;
        }
        if (seenIds.has(feat.id)) {
          errors.push(`[FEATURE_DUPLICATE_ID] Duplicate feature id '${feat.id}'.`);
        }
        seenIds.add(feat.id);

        if (!feat.status || !ALLOWED_FEATURE_STATUSES.has(feat.status)) {
          errors.push(`[FEATURE_BAD_STATUS] ${feat.id} has invalid status '${feat.status}'.`);
        }

        for (const docPath of feat.docs ?? []) {
          if (!fs.existsSync(path.join(ROOT, docPath))) {
            errors.push(`[FEATURE_MISSING_DOC] ${feat.id} references missing doc '${docPath}'.`);
          }
        }
        for (const testPath of feat.tests ?? []) {
          if (!fs.existsSync(path.join(ROOT, testPath))) {
            errors.push(`[FEATURE_MISSING_TEST] ${feat.id} references missing test '${testPath}'.`);
          }
        }
        if (feat.status === "verified" && (feat.tests ?? []).length === 0) {
          warnings.push(`[FEATURE_NO_TESTS] Verified feature '${feat.id}' lists no test files.`);
        }
      }
    } catch (err) {
      errors.push(
        `[FEATURE_LIST_INVALID_JSON] Failed parsing feature_list.json: ${
          err instanceof Error ? err.message : String(err)
        }`
      );
    }
  }

  // 4. Validate .env.example coverage against process.env usage in src/
  const envExamplePath = path.join(ROOT, ".env.example");
  if (!fs.existsSync(envExamplePath)) {
    errors.push("[ENV_EXAMPLE_MISSING] .env.example does not exist.");
  } else {
    const documentedKeys = parseEnvExampleKeys(envExamplePath);
    const srcFiles = walkTs(path.join(ROOT, "src"));
    const envRegex = /\bprocess\.env\.([A-Z0-9_]+)\b/g;
    const missingKeys = new Set<string>();

    for (const file of srcFiles) {
      const content = fs.readFileSync(file, "utf8");
      let match: RegExpExecArray | null;
      while ((match = envRegex.exec(content)) !== null) {
        const key = match[1];
        if (!RUNTIME_ENV_EXEMPTIONS.has(key) && !documentedKeys.has(key)) {
          missingKeys.add(key);
        }
      }
    }

    for (const missing of missingKeys) {
      errors.push(
        `[ENV_UNDOCUMENTED] process.env.${missing} used in src/ is missing from .env.example`
      );
    }
  }

  console.log("=== GymFlow Docs Consistency Check ===");
  console.log(`Scanned: ${mdFiles.length} markdown files | ${linkCount} relative links`);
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

  console.log("\n[PASS] Documentation and feature tracking consistency checks passed.");
}

main();
