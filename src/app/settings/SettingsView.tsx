"use client";

import * as React from "react";
import Link from "next/link";
import {
  Users,
  UserPlus,
  Bot,
  MessageSquare,
  ArrowRight,
  Dumbbell,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export interface SettingsViewProps {
  gym: {
    id: string;
    name: string;
    slug: string;
    status: string;
  };
  account: {
    id: string;
    email: string;
    createdAt: string;
    lastLoginAt: string | null;
  } | null;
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
}

export function SettingsView({
  gym,
  account,
  whatsAppIntegration,
  publishedQuestionnaire,
  plansCount,
}: SettingsViewProps) {
  return (
    <div className="space-y-8 max-w-5xl">
      {/* SECTION 1: Staff & Team Management */}
      <section className="space-y-4">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-bold text-zinc-950 flex items-center gap-2">
              <Users className="h-4 w-4" />
              Staff & Team Management
            </h2>
            <p className="text-xs text-zinc-500">
              Manage operators and staff members who access and review customer WhatsApp leads.
            </p>
          </div>
          <Button
            size="sm"
            disabled
            className="h-8 text-xs bg-zinc-100 text-zinc-400 border border-zinc-200 cursor-not-allowed opacity-80"
          >
            <UserPlus className="h-3.5 w-3.5 mr-1.5" />
            Invite Staff Member
            <Badge variant="outline" className="ml-1.5 text-[9px] bg-white border-zinc-200 text-zinc-500">
              Coming Soon
            </Badge>
          </Button>
        </div>

        <Card className="border-zinc-200 shadow-xs bg-white">
          <CardHeader className="p-4 pb-2 border-b border-zinc-100">
            <CardTitle className="text-xs font-semibold text-zinc-700 uppercase tracking-wider">
              Active Team Members
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0 divide-y divide-zinc-100">
            {/* Primary Owner / Admin */}
            <div className="flex items-center justify-between p-4 hover:bg-zinc-50/50 transition-colors">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-zinc-950 text-white text-xs font-bold">
                  {account?.email.slice(0, 2).toUpperCase() || "OW"}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-zinc-950">
                      {gym.name} Owner
                    </span>
                    <Badge variant="outline" className="text-[9px] font-mono border-zinc-300 bg-zinc-100 text-zinc-800">
                      Primary Admin
                    </Badge>
                  </div>
                  <span className="text-xs text-zinc-500 font-mono">
                    {account?.email || "owner@gymflow.com"}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-4 text-xs text-zinc-500">
                <div className="text-right hidden sm:block">
                  <span className="text-[10px] text-zinc-400 block font-mono">Role Access</span>
                  <span className="font-medium text-zinc-800">Full Workspace Admin</span>
                </div>
                <Badge variant="outline" className="text-[10px] bg-white border-zinc-200 text-zinc-700">
                  Active
                </Badge>
              </div>
            </div>

            {/* Multi-seat team members roadmap info */}
            <div className="p-4 bg-zinc-50/50 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-zinc-500">
              <span>Multi-seat staff invitations and role-based permissions will be available in an upcoming release.</span>
              <span className="text-[11px] font-mono text-zinc-400 shrink-0">Single Admin Mode</span>
            </div>
          </CardContent>
        </Card>

      </section>

      {/* SECTION 2: Chatbot Configuration Link */}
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

      {/* SECTION 3: WhatsApp Connection */}
      <section className="space-y-4">
        <div>
          <h2 className="text-base font-bold text-zinc-950 flex items-center gap-2">
            <MessageSquare className="h-4 w-4" />
            WhatsApp Connection
          </h2>
          <p className="text-xs text-zinc-500">
            Business phone number status and WhatsApp automation settings.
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

      {/* SECTION 4: Membership Plans Management */}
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

