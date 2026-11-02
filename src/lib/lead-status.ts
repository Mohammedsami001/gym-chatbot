export type LeadStatusType =
  | "NEW"
  | "INTERESTED"
  | "TRIAL_BOOKED"
  | "CONVERTED"
  | "LOST";

export const LEAD_STATUS_LABELS: Record<LeadStatusType | string, string> = {
  NEW: "New",
  INTERESTED: "Interested",
  TRIAL_BOOKED: "Trial Booked",
  CONVERTED: "Joined",
  LOST: "Lost",
};

export const LEAD_STATUS_BADGE_STYLES: Record<string, string> = {
  NEW: "border-blue-200 bg-blue-50 text-blue-700",
  INTERESTED: "border-amber-200 bg-amber-50 text-amber-700",
  TRIAL_BOOKED: "border-emerald-200 bg-emerald-50 text-emerald-700 font-medium",
  CONVERTED: "border-emerald-200 bg-emerald-50 text-emerald-700 font-medium",
  LOST: "border-zinc-200 bg-zinc-50 text-zinc-500",
};

export function getLeadStatusLabel(status: string | null | undefined): string {
  if (!status) return "";
  return LEAD_STATUS_LABELS[status] || status.replaceAll("_", " ");
}

