/**
 * Pure SaaS domain types and contracts (Types layer).
 * Decoupled from Prisma runtime clients and UI components.
 */

export type AccountRole = "SUPERADMIN" | "OWNER" | "STAFF";

export type AccountStatus = "ACTIVE" | "SUSPENDED" | "INVITED";

export type GymStatus = "ACTIVE" | "INACTIVE";

export type BotSailorIntegrationStatus =
  | "REQUESTED"
  | "AWAITING_META_AUTHORIZATION"
  | "META_AUTHORIZED"
  | "BOTSAILOR_SETUP"
  | "TESTING"
  | "CONNECTED"
  | "FAILED"
  | "DISCONNECTED";

export interface RegisterGymInput {
  fullName: string;
  email: string;
  password: string;
  gymName: string;
  phone?: string;
}

export interface RegisterGymResult {
  success: boolean;
  error?: string;
  gymId?: string;
  gymSlug?: string;
  accountId?: string;
}

export interface GymProfileUpdateInput {
  name?: string;
  contactEmail?: string;
  contactPhone?: string;
  address?: string;
  description?: string;
  operatingHours?: string;
  logoUrl?: string;
  onboardingCompletedAt?: Date | null;
}

export interface StaffInviteInput {
  email: string;
  name?: string;
  role?: AccountRole;
  password?: string;
}

export interface BotSailorRecentEvent {
  id: string;
  type: string;
  status: "SUCCESS" | "SKIPPED" | "FAILED";
  description: string;
  phoneE164?: string;
  customerName?: string;
  createdAt: string;
  timeAgo: string;
}

export interface BotSailorIntegrationStats {
  isConfigured: boolean;
  webhookUrl: string;
  status?: string;
  phoneE164?: string | null;
  wabaId?: string | null;
  tokenPrefix?: string | null;
  verifiedAt?: string | null;
  metaAuthorizedAt?: string | null;
  adminNotes?: string | null;
  totalSubmissions: number;
  totalSuccess: number;
  totalSkipped: number;
  totalFailed: number;
  lastSuccessAt: string | null;
  lastReceivedAt: string | null;
  recentEvents: BotSailorRecentEvent[];
}

export interface BotSailorIntegrationSummary {
  id: string;
  gymId: string;
  status: BotSailorIntegrationStatus;
  phoneE164: string | null;
  displayPhoneNumber: string | null;
  metaPortfolioId: string | null;
  wabaId: string | null;
  botId: string | null;
  webhookTokenPrefix: string;
  requestedAt: string;
  metaAuthorizedAt: string | null;
  verifiedAt: string | null;
  lastWebhookAt: string | null;
  adminNotes: string | null;
}

export interface SuperAdminGymSummary {
  id: string;
  name: string;
  slug: string;
  status: "ACTIVE" | "INACTIVE";
  contactEmail: string | null;
  contactPhone: string | null;
  createdAt: string;
  onboardingCompletedAt: string | null;
  ownerAccount: {
    id: string;
    name: string | null;
    email: string;
    status: AccountStatus;
    lastLoginAt: string | null;
  } | null;
  botSailorIntegration: BotSailorIntegrationSummary | null;
  counts: {
    leads: number;
    customers: number;
    trials: number;
    staff: number;
  };
}
