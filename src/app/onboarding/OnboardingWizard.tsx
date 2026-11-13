"use client";

import { useState, useActionState } from "react";
import { completeOnboardingAction, type OnboardingActionResult } from "./actions";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Building2, MessageSquare, Dumbbell, ShieldCheck, CheckCircle2, ArrowRight, ArrowLeft } from "lucide-react";

interface PlanSummary {
  id: string;
  name: string;
  price: number;
  durationLabel: string | null;
  benefits: string[];
}

interface OnboardingWizardProps {
  gym: {
    id: string;
    name: string;
    slug: string;
    contactPhone?: string | null;
    address?: string | null;
    operatingHours?: string | null;
    description?: string | null;
  };
  integration: {
    status: string;
    displayPhoneNumber?: string | null;
    metaPortfolioId?: string | null;
    webhookTokenPrefix?: string | null;
  } | null;
  plans: PlanSummary[];
}

export function OnboardingWizard({ gym, integration, plans }: OnboardingWizardProps) {
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3>(1);
  const [state, formAction, isPending] = useActionState<OnboardingActionResult | null, FormData>(
    completeOnboardingAction,
    null
  );

  return (
    <div className="w-full max-w-2xl mx-auto space-y-6">
      {/* Stepper Header */}
      <div className="flex items-center justify-between border-b border-zinc-200 pb-4">
        <div className="flex items-center gap-3">
          <div
            className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold transition ${
              currentStep === 1
                ? "bg-zinc-950 text-white"
                : currentStep > 1
                ? "bg-zinc-200 text-zinc-900"
                : "bg-zinc-100 text-zinc-400"
            }`}
          >
            1
          </div>
          <div className="text-left">
            <p className="text-xs font-semibold text-zinc-900">Gym Profile</p>
            <p className="text-[11px] text-zinc-500">Address & Hours</p>
          </div>
        </div>

        <div className="h-0.5 w-12 bg-zinc-200" />

        <div className="flex items-center gap-3">
          <div
            className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold transition ${
              currentStep === 2
                ? "bg-zinc-950 text-white"
                : currentStep > 2
                ? "bg-zinc-200 text-zinc-900"
                : "bg-zinc-100 text-zinc-400"
            }`}
          >
            2
          </div>
          <div className="text-left">
            <p className="text-xs font-semibold text-zinc-900">WhatsApp & Meta</p>
            <p className="text-[11px] text-zinc-500">Guided Connection</p>
          </div>
        </div>

        <div className="h-0.5 w-12 bg-zinc-200" />

        <div className="flex items-center gap-3">
          <div
            className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold transition ${
              currentStep === 3
                ? "bg-zinc-950 text-white"
                : "bg-zinc-100 text-zinc-400"
            }`}
          >
            3
          </div>
          <div className="text-left">
            <p className="text-xs font-semibold text-zinc-900">Review & Launch</p>
            <p className="text-[11px] text-zinc-500">Starter Plans</p>
          </div>
        </div>
      </div>

      <form action={formAction}>
        {state?.error && (
          <div
            role="alert"
            className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-900"
          >
            <p className="font-semibold">Setup error</p>
            <p className="mt-0.5 text-red-700">{state.error}</p>
          </div>
        )}

        {/* STEP 1: Gym Details */}
        <div className={currentStep === 1 ? "block space-y-4" : "hidden"}>
          <Card className="border-zinc-200 bg-white shadow-none">
            <CardHeader className="pb-3">
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-zinc-900" />
                <CardTitle className="text-base font-bold text-zinc-900">
                  Gym Location & Hours
                </CardTitle>
              </div>
              <CardDescription className="text-xs text-zinc-500">
                Provide your gym&apos;s physical location and schedule so the WhatsApp assistant can accurately answer visiting member questions.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="address" className="text-xs font-medium text-zinc-700">
                  Physical Gym Address
                </Label>
                <Textarea
                  id="address"
                  name="address"
                  rows={2}
                  defaultValue={gym.address ?? ""}
                  placeholder="e.g. 4th Floor, City Center Mall, MG Road, Bengaluru"
                  className="text-xs border-zinc-200 resize-none"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="operatingHours" className="text-xs font-medium text-zinc-700">
                  Operating Hours
                </Label>
                <Input
                  id="operatingHours"
                  name="operatingHours"
                  defaultValue={gym.operatingHours ?? "Mon-Sat: 6:00 AM - 10:00 PM | Sun: 7:00 AM - 2:00 PM"}
                  placeholder="e.g. Mon-Sat: 6am - 10pm, Sun: 7am - 2pm"
                  className="h-8 text-xs border-zinc-200"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="contactPhone" className="text-xs font-medium text-zinc-700">
                  Front Desk / Support Phone
                </Label>
                <Input
                  id="contactPhone"
                  name="contactPhone"
                  defaultValue={gym.contactPhone ?? ""}
                  placeholder="+91 98765 43210"
                  className="h-8 text-xs border-zinc-200"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="description" className="text-xs font-medium text-zinc-700">
                  About Your Gym (Bio / Specializations)
                </Label>
                <Textarea
                  id="description"
                  name="description"
                  rows={3}
                  defaultValue={gym.description ?? ""}
                  placeholder="e.g. Premium fitness center specializing in strength training, CrossFit, weight management, and personal coaching."
                  className="text-xs border-zinc-200 resize-none"
                />
              </div>

              <div className="flex justify-end pt-2">
                <Button
                  type="button"
                  onClick={() => setCurrentStep(2)}
                  className="h-8 bg-zinc-950 text-xs font-medium text-white hover:bg-zinc-800"
                >
                  Continue to WhatsApp Setup <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* STEP 2: WhatsApp & Meta Business Setup */}
        <div className={currentStep === 2 ? "block space-y-4" : "hidden"}>
          <Card className="border-zinc-200 bg-white shadow-none">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <MessageSquare className="h-4 w-4 text-emerald-600" />
                  <CardTitle className="text-base font-bold text-zinc-900">
                    WhatsApp & Meta Business Asset Configuration
                  </CardTitle>
                </div>
                <Badge variant="outline" className="text-[11px] font-semibold border-amber-300 bg-amber-50 text-amber-800">
                  Status: {integration?.status || "REQUESTED"}
                </Badge>
              </div>
              <CardDescription className="text-xs text-zinc-500">
                GymFlow operates BotSailor centrally on your behalf. You retain 100% independent ownership of your Meta Business Portfolio and WhatsApp number.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-xs space-y-2 text-zinc-700">
                <div className="flex items-center gap-1.5 font-semibold text-zinc-900">
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                  Meta Ownership & Privacy Protection Policy
                </div>
                <ul className="list-disc pl-4 space-y-1 text-zinc-600 text-[11px]">
                  <li>
                    <strong>You own your Meta assets:</strong> Your Facebook Page, WhatsApp Business Account (WABA), and phone number remain under your company&apos;s direct control.
                  </li>
                  <li>
                    <strong>Zero password sharing:</strong> You will never be asked for your personal Facebook password, credentials, or OTP codes.
                  </li>
                  <li>
                    <strong>Guided Authorization:</strong> Our platform administrator will review your requested number and guide you through Meta&apos;s official partner authorization flow.
                  </li>
                </ul>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="step2Phone" className="text-xs font-medium text-zinc-700">
                  Official WhatsApp Business Phone Number
                </Label>
                <Input
                  id="step2Phone"
                  name="step2Phone"
                  defaultValue={integration?.displayPhoneNumber || gym.contactPhone || ""}
                  placeholder="+91 98765 43210"
                  className="h-8 text-xs border-zinc-200"
                />
                <p className="text-[11px] text-zinc-500">
                  Must be capable of receiving SMS or voice verification codes from Meta during onboarding.
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="metaPortfolioId" className="text-xs font-medium text-zinc-700">
                  Meta Business Portfolio ID (Optional)
                </Label>
                <Input
                  id="metaPortfolioId"
                  name="metaPortfolioId"
                  defaultValue={integration?.metaPortfolioId ?? ""}
                  placeholder="e.g. 123456789012345"
                  className="h-8 text-xs border-zinc-200"
                />
                <p className="text-[11px] text-zinc-500">
                  Found in your Meta Business Suite &gt; Settings &gt; Business Info. Leave blank if you need help finding it.
                </p>
              </div>

              {integration?.webhookTokenPrefix && (
                <div className="rounded-md border border-zinc-200 bg-zinc-50 p-3 text-xs">
                  <span className="text-[11px] font-semibold text-zinc-500 uppercase tracking-wider">
                    Dedicated Webhook Token Prefix:
                  </span>
                  <p className="mt-1 font-mono text-xs text-zinc-800">
                    {integration.webhookTokenPrefix}••••••••••••••••••••••••
                  </p>
                </div>
              )}

              <div className="flex items-center justify-between pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setCurrentStep(1)}
                  className="h-8 text-xs font-medium"
                >
                  <ArrowLeft className="mr-1.5 h-3.5 w-3.5" /> Back
                </Button>
                <Button
                  type="button"
                  onClick={() => setCurrentStep(3)}
                  className="h-8 bg-zinc-950 text-xs font-medium text-white hover:bg-zinc-800"
                >
                  Review Plans & Complete <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* STEP 3: Starter Membership Plans & Launch */}
        <div className={currentStep === 3 ? "block space-y-4" : "hidden"}>
          <Card className="border-zinc-200 bg-white shadow-none">
            <CardHeader className="pb-3">
              <div className="flex items-center gap-2">
                <Dumbbell className="h-4 w-4 text-zinc-900" />
                <CardTitle className="text-base font-bold text-zinc-900">
                  Starter Membership Plans Configured
                </CardTitle>
              </div>
              <CardDescription className="text-xs text-zinc-500">
                We have generated 3 starter plans for {gym.name}. Your WhatsApp bot and CRM dashboard are pre-configured to recommend these. You can customize prices and add new plans anytime in Settings.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {plans.map((plan) => (
                  <div
                    key={plan.id}
                    className="rounded-lg border border-zinc-200 bg-zinc-50/50 p-3 flex flex-col justify-between"
                  >
                    <div>
                      <p className="font-semibold text-xs text-zinc-900">{plan.name}</p>
                      <p className="mt-1 text-sm font-bold text-zinc-900">
                        ₹{plan.price.toLocaleString("en-IN")}{" "}
                        <span className="text-[11px] font-normal text-zinc-500">
                          / {plan.durationLabel || "duration"}
                        </span>
                      </p>
                      <ul className="mt-3 space-y-1">
                        {plan.benefits.slice(0, 3).map((benefit, i) => (
                          <li key={i} className="flex items-center gap-1.5 text-[11px] text-zinc-600">
                            <CheckCircle2 className="h-3 w-3 text-emerald-600 shrink-0" />
                            <span className="truncate">{benefit}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                ))}
              </div>

              <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 flex items-start gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 mt-0.5 shrink-0" />
                <div>
                  <p className="font-semibold">Your workspace is ready</p>
                  <p className="text-[11px] text-emerald-700 mt-0.5">
                    Clicking &ldquo;Launch Dashboard&rdquo; completes your onboarding and takes you directly to your live lead management and CRM workspace.
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setCurrentStep(2)}
                  className="h-8 text-xs font-medium"
                >
                  <ArrowLeft className="mr-1.5 h-3.5 w-3.5" /> Back
                </Button>
                <Button
                  type="submit"
                  disabled={isPending}
                  className="h-8 bg-zinc-950 text-xs font-medium text-white hover:bg-zinc-800"
                >
                  {isPending ? "Finishing Setup..." : "Launch GymFlow Dashboard"}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </form>
    </div>
  );
}

