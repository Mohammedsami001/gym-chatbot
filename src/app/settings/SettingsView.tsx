"use client";

import Link from "next/link";
import { Bot, MessageSquare, ArrowRight, Dumbbell } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { BotSailorIntegrationStats } from "@/types";
import { GymProfileCard } from "./_components/GymProfileCard";
import { StaffManagementCard, type GymAccountItem } from "./_components/StaffManagementCard";
import { BotSailorIntegrationCard } from "./_components/BotSailorIntegrationCard";

export interface SettingsViewProps {
  gym: {
    id: string;
    name: string;
    slug: string;
    status: string;
    contactEmail?: string | null;
    contactPhone?: string | null;
    address?: string | null;
    operatingHours?: string | null;
    description?: string | null;
  };
  account: {
    id: string;
    email: string;
    role?: string;
    createdAt: string;
    lastLoginAt: string | null;
  } | null;
  accounts: GymAccountItem[];
  whatsAppIntegration: {
    id: string;
    phoneNumberId: string;
    displayPhoneNumber: string | null;
    businessAccountId: string | null;
    isActive: boolean;
  } | null;
  publishedQuestionnaire: {
    version: number;
    questionsCount: number;
    status: string;
  } | null;
  plansCount: number;
  botSailorStats?: BotSailorIntegrationStats;
}

export function SettingsView({
  gym,
  account,
  accounts,
  whatsAppIntegration,
  publishedQuestionnaire,
  plansCount,
  botSailorStats,
}: SettingsViewProps) {
  return (
    <div className="space-y-8 max-w-5xl">
      {/* SECTION 1: Gym Profile & Operating Details */}
      <GymProfileCard gym={gym} />

      {/* SECTION 2: Staff & Team Management */}
      <StaffManagementCard
        gymName={gym.name}
        accounts={accounts}
        currentAccountRole={account?.role}
      />

      {/* SECTION 3: BotSailor WhatsApp Integration (Live Webhook & Diagnostics) */}
      <BotSailorIntegrationCard stats={botSailorStats} />

      {/* SECTION 4: Native Meta WhatsApp Connection */}
      <section className="space-y-4">
        <div>
          <h2 className="text-base font-bold text-zinc-950 flex items-center gap-2">
            <MessageSquare className="h-4 w-4" />
            Meta WhatsApp Cloud API (Native Direct)
          </h2>
          <p className="text-xs text-zinc-500">
            Direct Cloud API connection for Meta Graph API v22.0 integration.
          </p>
        </div>

        <Card className="border-zinc-200 shadow-xs bg-white">
          <CardContent className="p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-zinc-100">
              <div className="flex items-center gap-3">
                <div
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                    whatsAppIntegration?.isActive
                      ? "bg-zinc-950 text-white"
                      : "bg-zinc-100 text-zinc-400"
                  }`}
                >
                  <MessageSquare className="h-4 w-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-zinc-950">
                      WhatsApp Business Account
                    </span>
                    <Badge
                      variant="outline"
                      className={`text-[9px] font-medium ${
                        whatsAppIntegration?.isActive
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : "bg-zinc-100 text-zinc-600 border-zinc-200"
                      }`}
                    >
                      {whatsAppIntegration?.isActive ? "Connected" : "Not Connected"}
                    </Badge>
                  </div>
                  <span className="text-xs text-zinc-500 font-mono">
                    {whatsAppIntegration?.displayPhoneNumber ||
                      (whatsAppIntegration?.isActive
                        ? "Active WhatsApp business number"
                        : "No WhatsApp business phone number connected")}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Button asChild variant="outline" size="xs" className="h-7 text-xs border-zinc-200">
                  <Link href="/preview">
                    WhatsApp Preview
                  </Link>
                </Button>
              </div>
            </div>

            <div className="rounded-lg bg-zinc-50 p-3.5 border border-zinc-100 text-xs text-zinc-600 leading-relaxed">
              {whatsAppIntegration?.isActive ? (
                <p>
                  Your WhatsApp Business account is active. Incoming messages from prospects automatically start the qualification flow and schedule trial requests.
                </p>
              ) : (
                <p>
                  Connect your WhatsApp Business number to begin automatically qualifying incoming enquiries and booking trial sessions. You can test the experience anytime using <strong>WhatsApp Preview</strong>.
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      </section>

      {/* SECTION 5: Chatbot Questionnaire Configuration Link */}
      <section className="space-y-4">
        <div>
          <h2 className="text-base font-bold text-zinc-950 flex items-center gap-2">
            <Bot className="h-4 w-4" />
            Chatbot Questionnaire & Flow
          </h2>
          <p className="text-xs text-zinc-500">
            Configure the questions and options asked to prospective members on WhatsApp.
          </p>
        </div>

        <Card className="border-zinc-200 shadow-xs bg-white">
          <CardContent className="p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-zinc-950">
                  WhatsApp Conversation Flow
                </span>
                <Badge variant="outline" className="text-[10px] font-mono border-zinc-200 bg-zinc-50 text-zinc-700">
                  {publishedQuestionnaire ? `Published v${publishedQuestionnaire.version}` : "Draft in Setup"}
                </Badge>
              </div>
              <p className="text-xs text-zinc-600 max-w-xl leading-relaxed">
                Controls the automated qualification sequence: full name, age, fitness goals,
                preferred workout schedule, and trial session booking.
              </p>
              <div className="flex items-center gap-4 text-[11px] text-zinc-500 pt-1">
                <span>
                  <strong>{publishedQuestionnaire?.questionsCount ?? 5}</strong> questions active
                </span>
                <span>•</span>
                <span>Automated lead scoring enabled</span>
              </div>
            </div>

            <Button asChild size="sm" className="h-8 text-xs bg-zinc-950 text-white hover:bg-zinc-800 shrink-0">
              <Link href="/chatbot-setup">
                Open Questionnaire Builder
                <ArrowRight className="h-3.5 w-3.5 ml-1.5" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      </section>

      {/* SECTION 6: Membership Plans Management */}
      <section className="space-y-4">
        <div>
          <h2 className="text-base font-bold text-zinc-950 flex items-center gap-2">
            <Dumbbell className="h-4 w-4" />
            Membership Plans & Pricing
          </h2>
          <p className="text-xs text-zinc-500">
            Define pricing packages offered to prospects during WhatsApp chat qualification.
          </p>
        </div>

        <Card className="border-zinc-200 shadow-xs bg-white">
          <CardContent className="p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="space-y-1">
              <span className="text-sm font-bold text-zinc-950">
                Pricing Catalog
              </span>
              <p className="text-xs text-zinc-600 max-w-xl">
                Currently <strong>{plansCount}</strong> membership plans configured. Plans are
                dynamically referenced when prospects enquire about pricing in chat or when recording
                new conversions.
              </p>
            </div>
            <Button asChild size="sm" variant="outline" className="h-8 text-xs border-zinc-200 shrink-0">
              <Link href="/plans">
                Manage Plans
                <ArrowRight className="h-3.5 w-3.5 ml-1.5" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
