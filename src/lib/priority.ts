export type PriorityLevel = "HIGH" | "MEDIUM" | "LOW";

export interface PriorityBadgeStyle {
  label: "High" | "Medium" | "Low";
  bg: string;
  text: string;
  border: string;
  className: string;
}

export const PRIORITY_STYLES: Record<PriorityLevel, PriorityBadgeStyle> = {
  LOW: {
    label: "Low",
    bg: "#E8F3E9",
    text: "#39734A",
    border: "#E8F3E9",
    className: "bg-[#E8F3E9] text-[#39734A] border-[#E8F3E9]",
  },
  MEDIUM: {
    label: "Medium",
    bg: "#FFF3DF",
    text: "#95651E",
    border: "#FFF3DF",
    className: "bg-[#FFF3DF] text-[#95651E] border-[#FFF3DF]",
  },
  HIGH: {
    label: "High",
    bg: "#FBE8E8",
    text: "#A64D4D",
    border: "#FBE8E8",
    className: "bg-[#FBE8E8] text-[#A64D4D] border-[#FBE8E8]",
  },
};

export function getPriorityBadgeStyle(priority: string | null | undefined): PriorityBadgeStyle {
  const normalized = (priority || "").toUpperCase();
  if (normalized === "HIGH") return PRIORITY_STYLES.HIGH;
  if (normalized === "LOW") return PRIORITY_STYLES.LOW;
  return PRIORITY_STYLES.MEDIUM;
}

