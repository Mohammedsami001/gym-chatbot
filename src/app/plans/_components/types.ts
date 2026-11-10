export interface PlanFormState {
  name: string;
  description: string;
  durationValue: number;
  durationUnit: string;
  durationLabel: string;
  price: string;
  offerPrice: string;
  currency: string;
  facilitiesText: string;
  benefitsText: string;
  trialOffer: string;
  isActive: boolean;
}

export const INITIAL_PLAN_FORM_STATE: PlanFormState = {
  name: "",
  description: "",
  durationValue: 1,
  durationUnit: "months",
  durationLabel: "",
  price: "",
  offerPrice: "",
  currency: "INR",
  facilitiesText: "",
  benefitsText: "",
  trialOffer: "",
  isActive: true,
};
