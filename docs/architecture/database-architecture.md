# Database Architecture

GymFlow uses **Neon PostgreSQL** accessed through **Prisma ORM 7.10.1** with `@prisma/adapter-pg` (`src/lib/prisma.ts`). Schema source of truth is [`prisma/schema.prisma`](../../prisma/schema.prisma).

## Connection Split
- **Application Runtime (`DATABASE_URL`)**: Neon pooled connection string (`-pooler`) consumed via `@prisma/adapter-pg` in `src/lib/prisma.ts`. Note: `sanitizeConnectionString()` upgrades `sslmode=require` (without `uselibpqcompat`) to `sslmode=verify-full` to suppress `pg-connection-string` SSL warnings.
- **Schema Migrations (`DIRECT_URL`)**: Direct non-pooled connection configured in [`prisma7.config.ts`](../../prisma7.config.ts) because PostgreSQL DDL locks require session-level connections.

## Domain Models (14 Tables, 10 Enums)

### Tenant & Authentication
- **`Gym`**: Root tenant (`slug` unique, `GymStatus`: `ACTIVE` | `INACTIVE`). All business tables reference `gymId` with cascading deletes.
- **`GymAccount`**: One login account per gym MVP (`gymId` unique, `email` unique, scrypt `passwordHash`, `failedLoginAttempts`, `lockedUntil`).
- **`DashboardSession`**: Stores SHA-256 `sessionTokenHash` (unique), `expiresAt`, `lastActiveAt`, `userAgent`, `ipAddress`. Indexed on `[sessionTokenHash]` and `[gymId, expiresAt]`.

### CRM & Lead Pipeline
- **`Customer`**: Unique per tenant via `@@unique([gymId, phoneE164])`. Stores `name`, `age`, `gender`.
- **`Lead`**: 1:1 with `Customer` (`customerId` unique). Tracks `LeadStatus` (`NEW`, `INTERESTED`, `TRIAL_BOOKED`, `CONVERTED`, `LOST`), `Priority` (`HIGH`, `MEDIUM`, `LOW`) via `calculatedPriority` + optional staff `priorityOverride`, `convertedAt`, `convertedPlanId`, `conversionNotes`, and `closedAt`. Indexed on `[gymId, status, updatedAt]`, `[gymId, calculatedPriority]`, `[gymId, convertedAt]`.
- **`TrialRequest`**: Appointment scheduling (`requestedFor`, `TrialStatus`: `PENDING`, `CONTACTED`, `CONFIRMED`, `RESCHEDULED`, `DECLINED`, `COMPLETED`, `NO_SHOW`). Indexed on `[gymId, status, requestedFor]` and `[leadId, createdAt]`.
- **`ActivityEvent`**: Audit timeline spanning CRM actions, BotSailor events, and message logs (`type`, `description`, `metadata` JSON). Indexed on `[gymId, createdAt]`, `[leadId, createdAt]`, `[customerId, createdAt]`.

### Questionnaire & Conversion Flows
- **`QuestionnaireVersion`**: Per-gym versioned configs (`DRAFT`, `PUBLISHED`, `ARCHIVED`), unique `[gymId, version]`.
- **`EnquirySession`**: Tracks customer enquiry session lifecycle (`ACTIVE`, `COMPLETED`, `ABANDONED`), `currentQuestionKey`, `startedAt`, `lastCustomerActivityAt` (advanced exclusively by genuine customer-originated interactions), `completedAt`, and `abandonedAt`. Indexed on `[gymId, customerId, status]`, `[leadId, startedAt]`, and `[status, lastCustomerActivityAt]`, plus a Prisma 7 filtered partial unique index `EnquirySession_gymId_customerId_active_key` (`WHERE ("status" = 'ACTIVE')`) guaranteeing at most one `ACTIVE` session per `(gymId, customerId)`.
- **`AnswerHistory`**: Immutable revisioned answer log (`@@unique([sessionId, questionKey, revision])`). Current answers carry `isCurrent = true`; edits mark prior rows `isCurrent = false` and increment `revision`. Each session's answers remain isolated to its own `sessionId`.
- **`MembershipPlan`**: Plan offerings with `Decimal(10, 2)` `price`/`offerPrice`, `durationDays`, `benefits` JSON (`{ facilities, benefits }` or array), `isActive`.
- **`RecommendationSnapshot`**: Frozen snapshot of scored plan recommendation (`planSnapshot` JSON, `reason`, `isExactMatch`) tied to an `EnquirySession`.

### WhatsApp Transport & Idempotency
- **`WhatsAppIntegration`**: Per-gym Meta Cloud config (`phoneNumberId` unique, `encryptedToken` AES-256-GCM ciphertext, `isActive`).
- **`InboundWhatsAppMessage`**: Webhook lock table deduplicated on `@@unique([integrationId, providerMessageId])` (`RECEIVED` $\to$ `PROCESSING` $\to$ `PROCESSED` | `FAILED`).
- **`OutboundWhatsAppMessage`**: Transactional outbox keyed by unique `idempotencyKey` (`PENDING` $\to$ `SENT` $\to$ `DELIVERED` $\to$ `READ` | `FAILED`).

## Schema Invariants
- Never expose `Prisma.Decimal` directly from Server Components to Client Components without converting via `Number(...)` (e.g., `serializePlan` in `src/lib/plan-mutations.ts`).
- Every customer-facing query outside cookie lookup (`verifySessionToken`) and global webhook dispatch must filter explicitly by `gymId`.
