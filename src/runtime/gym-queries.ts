import { cache } from "react";
import "./cache";
import {
  getGymBySlug as getGymBySlugRaw,
  listLeadsForGym as listLeadsForGymRaw,
  getLeadMetricsForGym as getLeadMetricsForGymRaw,
  getDashboardOverviewData as getDashboardOverviewDataRaw,
  getSidebarMetricsForGym as getSidebarMetricsForGymRaw,
  listMembershipPlansForGym as listMembershipPlansForGymRaw,
  listAllMembershipPlansForGym as listAllMembershipPlansForGymRaw,
  getMembershipPlanMetricsForGym as getMembershipPlanMetricsForGymRaw,
  listTrialRequestsForGym as listTrialRequestsForGymRaw,
  getTrialMetricsForGym as getTrialMetricsForGymRaw,
  getGymSettingsData as getGymSettingsDataRaw,
  getClientsSummaryMetricsForGym as getClientsSummaryMetricsForGymRaw,
  findLeadForGym,
  findMembershipPlanForGym,
  findTrialRequestForGym,
  extractFitnessGoal,
  extractMembershipPreference,
  parsePlanFeatures,
} from "@/lib/gym-data";

export const getGymBySlug = cache(getGymBySlugRaw);
export const listLeadsForGym = cache(listLeadsForGymRaw);
export const getLeadMetricsForGym = cache(getLeadMetricsForGymRaw);
export const getDashboardOverviewData = cache(getDashboardOverviewDataRaw);
export const getSidebarMetricsForGym = cache(getSidebarMetricsForGymRaw);
export const listMembershipPlansForGym = cache(listMembershipPlansForGymRaw);
export const listAllMembershipPlansForGym = cache(listAllMembershipPlansForGymRaw);
export const getMembershipPlanMetricsForGym = cache(getMembershipPlanMetricsForGymRaw);
export const listTrialRequestsForGym = cache(listTrialRequestsForGymRaw);
export const getTrialMetricsForGym = cache(getTrialMetricsForGymRaw);
export const getGymSettingsData = cache(getGymSettingsDataRaw);
export const getClientsSummaryMetricsForGym = cache(getClientsSummaryMetricsForGymRaw);

export {
  findLeadForGym,
  findMembershipPlanForGym,
  findTrialRequestForGym,
  extractFitnessGoal,
  extractMembershipPreference,
  parsePlanFeatures,
};
