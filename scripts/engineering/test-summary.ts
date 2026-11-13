import { runStepsWithSummary } from "./health-check";
import { ensureSafeTestDatabase } from "../test-db-safety";

const INTEGRATION_SUITES = [
  "scripts/test-botsailor-webhook.ts",
  "scripts/test-pr1-1-data-integrity.ts",
  "scripts/test-pr2-1-phone-extraction.ts",
  "scripts/test-pr2-event-sources.ts",
  "scripts/test-pr3-customer-data-integrity.ts",
  "scripts/test-pr4-session-lifecycle.ts",
  "scripts/test-pr5-webhook-reliability.ts",
  "scripts/test-pr6-crm-lifecycle.ts",
  "scripts/test-pr7-clients-dashboard.ts",
  "scripts/test-pr8-e2e-production-readiness.ts",
  "scripts/test-multi-tenant-saas.ts",
  "scripts/test-chatbot-setup.ts",
  "scripts/test-auth-and-authorization.ts",
  "scripts/test-whatsapp-integration.ts",
  "scripts/test-conversation-engine.ts",
  "scripts/test-lead-actions.ts",
  "scripts/test-trial-actions.ts",
  "scripts/test-plan-actions.ts",
  "scripts/test-delete-client.ts",
  "scripts/test-cache-and-performance.ts",
  "scripts/test-tenant-isolation.ts",
];

function main() {
  const args = new Set(process.argv.slice(2));
  const includeIntegration = args.has("--integration");
  const filterPrefix = [...args].find((a) => a.startsWith("--match="))?.slice(8);

  const steps = [
    { label: "Offline unit tests", cmd: "npx", args: ["tsx", "scripts/unit-tests.ts"] },
  ];

  if (includeIntegration) {
    ensureSafeTestDatabase();
    const selected = filterPrefix
      ? INTEGRATION_SUITES.filter((s) => s.includes(filterPrefix))
      : INTEGRATION_SUITES;

    for (const suite of selected) {
      const shortName = suite.replace("scripts/", "");
      steps.push({ label: shortName, cmd: "npx", args: ["tsx", suite] });
    }
  }

  const summary = runStepsWithSummary("GymFlow Test Summary", steps, "test-summary");
  if (!summary.passed) {
    process.exit(1);
  }
}

main();
