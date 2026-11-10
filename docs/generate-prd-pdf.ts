import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

const ROOT_DIR = path.resolve(__dirname, "..");
const DOCS_DIR = path.join(ROOT_DIR, "docs");
const DIAGRAMS_DIR = path.join(DOCS_DIR, "diagrams");
const HTML_OUTPUT = path.join(DOCS_DIR, "backend-prd.html");
const PDF_OUTPUT = path.join(DOCS_DIR, "GymFlow-Backend-PRD.pdf");

// Read SVG diagrams
const sysArchSvg = fs.readFileSync(path.join(DIAGRAMS_DIR, "system-architecture.svg"), "utf8");
const waFlowSvg = fs.readFileSync(path.join(DIAGRAMS_DIR, "whatsapp-flow.svg"), "utf8");
const outboxSvg = fs.readFileSync(path.join(DIAGRAMS_DIR, "outbox-lifecycle.svg"), "utf8");
const roadmapSvg = fs.readFileSync(path.join(DIAGRAMS_DIR, "implementation-roadmap.svg"), "utf8");

const htmlContent = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>GymFlow Backend PRD — Services & WhatsApp Architecture</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 14mm 14mm 16mm 14mm;
      @bottom-right {
        content: counter(page);
      }
    }

    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }

    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      color: #1e293b;
      line-height: 1.5;
      font-size: 11pt;
      background: #ffffff;
      padding: 0;
    }

    .container {
      max-width: 100%;
      margin: 0 auto;
    }

    /* Cover / Header */
    .header-banner {
      border-bottom: 3px solid #0284c7;
      padding-bottom: 16px;
      margin-bottom: 24px;
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
    }

    .logo-badge {
      display: inline-block;
      background: #0f172a;
      color: #38bdf8;
      font-size: 11pt;
      font-weight: 800;
      letter-spacing: 0.5px;
      padding: 6px 14px;
      border-radius: 6px;
      margin-bottom: 8px;
    }

    h1 {
      font-size: 20pt;
      font-weight: 800;
      color: #0f172a;
      line-height: 1.2;
      margin-bottom: 6px;
    }

    .subtitle {
      font-size: 11pt;
      color: #64748b;
      font-weight: 500;
    }

    .meta-box {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      padding: 10px 14px;
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 12px;
      margin-bottom: 24px;
      font-size: 9pt;
    }

    .meta-item strong {
      display: block;
      color: #475569;
      text-transform: uppercase;
      font-size: 7.5pt;
      letter-spacing: 0.5px;
      margin-bottom: 2px;
    }

    .meta-item span {
      color: #0f172a;
      font-weight: 600;
    }

    h2 {
      font-size: 13.5pt;
      font-weight: 700;
      color: #0f172a;
      border-left: 4px solid #0284c7;
      padding-left: 10px;
      margin-top: 24px;
      margin-bottom: 12px;
      text-transform: uppercase;
      letter-spacing: 0.3px;
    }

    h3 {
      font-size: 11.5pt;
      font-weight: 700;
      color: #1e293b;
      margin-top: 14px;
      margin-bottom: 8px;
    }

    p {
      margin-bottom: 10px;
      color: #334155;
      font-size: 10pt;
      line-height: 1.55;
    }

    /* Tables */
    table {
      width: 100%;
      border-collapse: collapse;
      margin: 12px 0 18px 0;
      font-size: 9pt;
    }

    th, td {
      border: 1px solid #cbd5e1;
      padding: 8px 10px;
      text-align: left;
      vertical-align: top;
    }

    th {
      background: #0f172a;
      color: #f8fafc;
      font-weight: 600;
      font-size: 8.5pt;
      letter-spacing: 0.3px;
    }

    tr:nth-child(even) {
      background: #f8fafc;
    }

    td strong {
      color: #0f172a;
    }

    td code {
      background: #e2e8f0;
      color: #0f172a;
      padding: 1px 4px;
      border-radius: 3px;
      font-size: 8pt;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    }

    /* Diagram Containers */
    .diagram-card {
      background: #0f172a;
      border: 1px solid #334155;
      border-radius: 8px;
      padding: 12px;
      margin: 14px 0 20px 0;
      page-break-inside: avoid;
      box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1);
    }

    .diagram-card svg {
      width: 100%;
      height: auto;
      display: block;
      border-radius: 6px;
    }

    .diagram-caption {
      text-align: center;
      font-size: 8.5pt;
      color: #64748b;
      margin-top: 6px;
      font-style: italic;
    }

    /* Callout Boxes */
    .callout {
      border-left: 4px solid #10b981;
      background: #f0fdf4;
      border-radius: 4px;
      padding: 10px 14px;
      margin: 12px 0;
      font-size: 9.5pt;
      color: #065f46;
    }

    .callout-title {
      font-weight: 700;
      margin-bottom: 4px;
      color: #047857;
    }

    .callout-amber {
      border-left-color: #f59e0b;
      background: #fffbeb;
      color: #92400e;
    }
    .callout-amber .callout-title {
      color: #b45309;
    }

    ul, ol {
      margin: 8px 0 12px 20px;
      font-size: 9.5pt;
      color: #334155;
    }

    li {
      margin-bottom: 4px;
    }

    /* Milestones Grid */
    .milestone-item {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      padding: 10px 12px;
      margin-bottom: 8px;
      page-break-inside: avoid;
    }

    .milestone-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 4px;
    }

    .milestone-title {
      font-weight: 700;
      color: #0f172a;
      font-size: 10pt;
    }

    .badge {
      display: inline-block;
      padding: 2px 8px;
      border-radius: 4px;
      font-size: 7.5pt;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }

    .badge-ready {
      background: #dcfce7;
      color: #15803d;
      border: 1px solid #86efac;
    }

    .badge-next {
      background: #e0f2fe;
      color: #0369a1;
      border: 1px solid #7dd3fc;
    }

    .badge-queued {
      background: #f1f5f9;
      color: #64748b;
      border: 1px solid #cbd5e1;
    }

    .page-break {
      page-break-before: always;
    }

    .no-break {
      page-break-inside: avoid;
    }

    .footer {
      margin-top: 30px;
      border-top: 1px solid #cbd5e1;
      padding-top: 8px;
      font-size: 8pt;
      color: #94a3b8;
      display: flex;
      justify-content: space-between;
    }
  </style>
</head>
<body>
  <div class="container">
    <!-- Header -->
    <div class="header-banner">
      <div>
        <div class="logo-badge">GYMFLOW TECH SPEC</div>
        <h1>Backend Architecture & WhatsApp PRD</h1>
        <div class="subtitle">Complete Backend Services, WhatsApp Cloud API Flow, and Implementation Roadmap</div>
      </div>
    </div>

    <!-- Metadata Grid -->
    <div class="meta-box">
      <div class="meta-item">
        <strong>Document Version</strong>
        <span>v2.1 (Executive)</span>
      </div>
      <div class="meta-item">
        <strong>Target Stack</strong>
        <span>Next.js 16 • Neon • Prisma 7</span>
      </div>
      <div class="meta-item">
        <strong>WhatsApp API</strong>
        <span>Cloud API (Graph v21.0)</span>
      </div>
      <div class="meta-item">
        <strong>Status</strong>
        <span>Approved for Backend Coding</span>
      </div>
    </div>

    <!-- Section 1 -->
    <h2>1. Executive Summary &amp; Scope</h2>
    <p>
      GymFlow automates prospective gym member qualification, membership plan recommendations, and free trial appointment scheduling directly over WhatsApp. Every customer interaction, qualification answer, and trial booking is synchronized in real time with an isolated, multi-tenant web dashboard for gym owners and front-desk staff.
    </p>
    <div class="callout">
      <div class="callout-title">Core Objective</div>
      Eliminate lead drop-off by responding to inbound WhatsApp inquiries instantly (&lt; 2s), automatically capturing fitness goals and preferred schedules, and escalating qualified trial requests into the staff pipeline.
    </div>

    <!-- Section 2 -->
    <h2>2. System Architecture</h2>
    <p>
      The architecture is split into three decoupled operational tiers: the external WhatsApp Network, the Next.js serverless application core with cryptographic and conversational state services, and the Neon PostgreSQL data tier.
    </p>

    <div class="diagram-card">
      ${sysArchSvg}
    </div>
    <div class="diagram-caption">Figure 1: High-level GymFlow multi-tenant system architecture and cross-boundary data flow.</div>

    <!-- Section 3 -->
    <div class="page-break"></div>
    <h2>3. Backend Services &amp; Responsibilities</h2>
    <p>
      The backend is structured into single-responsibility services within <code>src/lib/</code> and Next.js App Router handlers:
    </p>

    <table>
      <thead>
        <tr>
          <th style="width: 22%;">Service Name</th>
          <th style="width: 32%;">Location</th>
          <th>Primary Responsibilities</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>Webhook Handler</strong></td>
          <td><code>src/app/api/webhook/whatsapp/route.ts</code></td>
          <td>Meta verification handshake (<code>GET</code>), inbound event ingestion (<code>POST</code>), 512KB payload ceiling enforcement, delivery receipt dispatch.</td>
        </tr>
        <tr>
          <td><strong>Crypto &amp; Auth Guard</strong></td>
          <td><code>src/lib/whatsapp/crypto.ts</code></td>
          <td>HMAC-SHA256 signature verification (<code>timingSafeEqual</code>), AES-256-GCM token encryption/decryption at rest for gym credentials.</td>
        </tr>
        <tr>
          <td><strong>Idempotency Service</strong></td>
          <td><code>src/lib/conversation/idempotency.ts</code></td>
          <td>Locks incoming messages via <code>[integrationId, providerMessageId]</code>; transitions <code>RECEIVED &rarr; PROCESSING &rarr; PROCESSED</code>; blocks duplicates.</td>
        </tr>
        <tr>
          <td><strong>Conversation Engine</strong></td>
          <td><code>src/lib/conversation/engine.ts</code></td>
          <td>Master state machine: Customer/Lead resolution, question sequencing, answer validation, trial booking, global commands (<code>BACK</code>, <code>STARTOVER</code>, <code>DELETE</code>, <code>PLANS</code>, <code>JOIN</code>, <code>TRIAL</code>).</td>
        </tr>
        <tr>
          <td><strong>Questionnaire Flow</strong></td>
          <td><code>src/lib/conversation/question-flow.ts</code><br/><code>src/lib/conversation/answer-store.ts</code></td>
          <td>Traverses version-locked questionnaires; dynamic visibility evaluation; type validation (text, number, choices); revision-tracked answer persistence.</td>
        </tr>
        <tr>
          <td><strong>Trial Booking Service</strong></td>
          <td><code>src/lib/conversation/trial-service.ts</code></td>
          <td>Parses natural language date heuristics; creates <code>TrialRequest</code> (<code>PENDING</code>); escalates lead status to <code>TRIAL_BOOKED</code> and priority to <code>HIGH</code>.</td>
        </tr>
        <tr>
          <td><strong>Transactional Outbox</strong></td>
          <td><code>src/lib/whatsapp/outbound.ts</code><br/><code>src/lib/whatsapp/adapter.ts</code></td>
          <td>Persists outgoing messages in <code>OutboundWhatsAppMessage</code>; dispatches to Meta Graph API v21.0; enforces monotonic status hierarchy.</td>
        </tr>
        <tr>
          <td><strong>Tenant Cache</strong></td>
          <td><code>src/lib/gym-data.ts</code><br/><code>src/lib/cache/tenant-cache.ts</code></td>
          <td>Generation-tracked in-memory cache; coalesces in-flight duplicate queries; invalidates instantly upon inbound webhook activity.</td>
        </tr>
        <tr>
          <td><strong>Dashboard Auth</strong></td>
          <td><code>src/lib/auth/</code><br/><code>src/app/login/actions.ts</code></td>
          <td>HTTP-only, SameSite session cookies; SHA-256 hashed DB session tokens; brute-force login lockout; strict <code>assertGymOwnership</code> server action guards.</td>
        </tr>
      </tbody>
    </table>

    <!-- Section 4 -->
    <h2>4. WhatsApp Cloud API Interaction Flow</h2>
    <p>
      The sequence below details the complete journey from the prospect sending a message to staff viewing the updated record on the dashboard:
    </p>

    <div class="diagram-card">
      ${waFlowSvg}
    </div>
    <div class="diagram-caption">Figure 2: End-to-end message lifecycle sequence across Meta, Webhook, Engine, Database, and Dashboard.</div>

    <!-- Section 4.2 Outbox -->
    <div class="page-break"></div>
    <h3>4.1 Transactional Outbox &amp; Delivery Lifecycle</h3>
    <p>
      To prevent double-sends and ensure resilience against network dropouts, GymFlow uses the <strong>Transactional Outbox Pattern</strong>. All outbound replies are committed to the database before network dispatch.
    </p>

    <div class="diagram-card">
      ${outboxSvg}
    </div>
    <div class="diagram-caption">Figure 3: Monotonic status transitions preventing delayed or out-of-order Meta webhooks from corrupting state.</div>

    <div class="callout callout-amber">
      <div class="callout-title">Monotonic Status Hierarchy</div>
      Delivery statuses follow strict priority: <code>PENDING (0) &lt; SENT (1) &lt; DELIVERED (2) &lt; READ (3)</code>. If a <code>delivered</code> webhook arrives after a <code>read</code> receipt, the status engine acknowledges the event with HTTP 200 without regressing the record.
    </div>

    <!-- Section 5 -->
    <h2>5. Webhook Specifications</h2>
    <div class="no-break">
      <h3>5.1 Verification Handshake (GET /api/webhook/whatsapp)</h3>
      <ul>
        <li><strong>Query Parameters:</strong> <code>hub.mode=subscribe</code>, <code>hub.verify_token=&lt;token&gt;</code>, <code>hub.challenge=&lt;challenge&gt;</code>.</li>
        <li><strong>Verification:</strong> Compares <code>hub.verify_token</code> against <code>WHATSAPP_VERIFY_TOKEN</code> environment variable.</li>
        <li><strong>Response:</strong> Returns <code>hub.challenge</code> string verbatim with status <code>200 OK</code> and <code>Content-Type: text/plain</code>.</li>
      </ul>

      <h3>5.2 Event Ingestion (POST /api/webhook/whatsapp)</h3>
      <ul>
        <li><strong>Security:</strong> Enforces <code>X-Hub-Signature-256</code> HMAC-SHA256 signature validation over the raw request body.</li>
        <li><strong>Payload Ceiling:</strong> 512 KB maximum body size (rejects oversized requests with HTTP <code>413 Payload Too Large</code>).</li>
        <li><strong>Tenant Routing:</strong> Resolves gym tenant by matching <code>metadata.phone_number_id</code> to active <code>WhatsAppIntegration</code>.</li>
        <li><strong>Latency:</strong> Acknowledges Meta with <code>200 OK ({ status: "ok" })</code> in &lt; 2 seconds.</li>
      </ul>
    </div>

    <!-- Section 6 -->
    <h2>6. Implementation Roadmap</h2>
    <p>
      Remaining backend development is broken into 5 isolated, testable milestones. Work begins immediately on Milestone 1:
    </p>

    <div class="diagram-card">
      ${roadmapSvg}
    </div>
    <div class="diagram-caption">Figure 4: Phased backend implementation roadmap and sequential dependency chain.</div>

    <div class="milestone-item">
      <div class="milestone-header">
        <span class="milestone-title">Milestone 1 — Outbox Asynchronous Retry Queue &amp; Worker</span>
        <span class="badge badge-ready">Ready to Code</span>
      </div>
      <p>
        <strong>Objective:</strong> Automatically retry outbound WhatsApp messages that encounter transient Meta failures (HTTP 5xx, rate limit codes 130429/131056).<br/>
        <strong>Deliverable:</strong> Background cron route <code>/api/cron/whatsapp-outbox/route.ts</code> with exponential backoff (1m, 2m, 4m, 8m, 16m) and maximum 5 attempts.
      </p>
    </div>

    <div class="milestone-item">
      <div class="milestone-header">
        <span class="milestone-title">Milestone 2 — Real-Time Dashboard Push Updates</span>
        <span class="badge badge-next">Next Up</span>
      </div>
      <p>
        <strong>Objective:</strong> Stream inbound inquiries, lead status changes, and trial requests to open dashboards instantly.<br/>
        <strong>Deliverable:</strong> Server-Sent Events (SSE) route <code>/api/realtime/events/route.ts</code> tied to tenant cache invalidation hooks.
      </p>
    </div>

    <div class="milestone-item">
      <div class="milestone-header">
        <span class="milestone-title">Milestone 3 — Real-Time Trial Slot Capacity</span>
        <span class="badge badge-queued">Queued</span>
      </div>
      <p>
        <strong>Objective:</strong> Prevent gym overbooking by validating requested appointment times against gym slot capacity limits before confirming.
      </p>
    </div>

    <div class="milestone-item">
      <div class="milestone-header">
        <span class="milestone-title">Milestone 4 — Multi-Seat Staff Invitation &amp; RBAC</span>
        <span class="badge badge-queued">Queued</span>
      </div>
      <p>
        <strong>Objective:</strong> Allow gym owners to invite front-desk staff with restricted roles (<code>OWNER</code>, <code>MANAGER</code>, <code>STAFF</code>).
      </p>
    </div>

    <div class="milestone-item">
      <div class="milestone-header">
        <span class="milestone-title">Milestone 5 — Inactivity Expiration &amp; Follow-Up Cron</span>
        <span class="badge badge-queued">Queued</span>
      </div>
      <p>
        <strong>Objective:</strong> Transition idle questionnaire sessions (&gt; 24h) to <code>ABANDONED</code>, freeing context for fresh customer prompts.
      </p>
    </div>

    <!-- Section 7 -->
    <h2>7. Boss Sign-Off &amp; Architecture Decisions</h2>
    <table>
      <thead>
        <tr>
          <th>Architectural Decision</th>
          <th>Recommended Choice</th>
          <th>Alternative</th>
          <th>Strategic Rationale</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>Background Retry Worker</strong></td>
          <td><strong>Vercel Cron (Option A)</strong></td>
          <td>External Redis / QStash</td>
          <td>Zero external service dependency; $0 added cost; 1-minute polling is optimal for outbox message retries.</td>
        </tr>
        <tr>
          <td><strong>Real-Time UI Push</strong></td>
          <td><strong>Server-Sent Events (Option A)</strong></td>
          <td>Pusher / Ably WebSocket</td>
          <td>Native Next.js HTTP streaming; zero per-message vendor fees; lightweight browser connection.</td>
        </tr>
        <tr>
          <td><strong>Trial Booking Capacity</strong></td>
          <td><strong>Daily Slot Counters (Option A)</strong></td>
          <td>Google Calendar OAuth</td>
          <td>Immediate setup for gym owners without requiring multi-tenant OAuth app approvals.</td>
        </tr>
        <tr>
          <td><strong>Meta WABA Model</strong></td>
          <td><strong>Single Tech Provider WABA</strong></td>
          <td>Individual Gym Meta Apps</td>
          <td>Standard multi-tenant SaaS model; onboard gyms seamlessly using Meta Embedded Signup.</td>
        </tr>
      </tbody>
    </table>

    <div class="footer">
      <span>GymFlow SaaS Platform • Engineering Architecture Specification</span>
      <span>Confidential &amp; Proprietary</span>
    </div>
  </div>
</body>
</html>
`;

fs.writeFileSync(HTML_OUTPUT, htmlContent, "utf8");
console.log(`Generated HTML at: ${HTML_OUTPUT}`);

// Run Chrome to generate PDF
const chromePath = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const command = `"${chromePath}" --headless=new --disable-gpu "--print-to-pdf=${PDF_OUTPUT}" --no-pdf-header-footer "${HTML_OUTPUT}"`;

console.log("Compiling PDF via headless Chrome...");
execSync(command, { stdio: "inherit" });

if (fs.existsSync(PDF_OUTPUT)) {
  const stats = fs.statSync(PDF_OUTPUT);
  console.log(`Successfully created PDF! Size: ${stats.size} bytes at ${PDF_OUTPUT}`);
} else {
  console.error("PDF generation failed: Output file not found.");
  process.exit(1);
}
