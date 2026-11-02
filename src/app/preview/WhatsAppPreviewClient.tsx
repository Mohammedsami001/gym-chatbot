"use client";

import * as React from "react";
import Link from "next/link";
import {
  Send,
  RotateCcw,
  RefreshCw,
  CheckCheck,
  ArrowRight,
  MessageSquare,
} from "lucide-react";
import {
  sendSimulatorMessageAction,
  getSimulatorStateAction,
  resetSimulatorConversationAction,
  type SimulatorStateResult,
} from "@/app/simulator/actions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { getPriorityBadgeStyle } from "@/lib/priority";
import { getLeadStatusLabel } from "@/lib/lead-status";

interface ChatMessage {
  id: string;
  sender: "customer" | "bot";
  text: string;
  quickReplies?: string[];
  timestamp: string;
}

interface WhatsAppPreviewClientProps {
  gym: {
    id: string;
    name: string;
    slug: string;
  };
  defaultPhone?: string;
}

export function WhatsAppPreviewClient({
  gym,
  defaultPhone = "+919876543210",
}: WhatsAppPreviewClientProps) {
  const [phoneNumber, setPhoneNumber] = React.useState(defaultPhone);
  const [inputText, setInputText] = React.useState("");
  const [isPending, startTransition] = React.useTransition();
  const [dbState, setDbState] = React.useState<SimulatorStateResult | null>(null);
  const [errorBanner, setErrorBanner] = React.useState<string | null>(null);

  const [messages, setMessages] = React.useState<ChatMessage[]>([]);

  const messagesEndRef = React.useRef<HTMLDivElement>(null);
  const messageCounterRef = React.useRef(1);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  React.useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // Load database state for current phone
  const refreshDbState = React.useCallback(async () => {
    try {
      const res = await getSimulatorStateAction({
        gymSlug: gym.slug,
        phone: phoneNumber,
      });
      if (res.success && res.data) {
        setDbState(res.data);
      }
    } catch {
      // Non-blocking
    }
  }, [gym.slug, phoneNumber]);

  React.useEffect(() => {
    let active = true;
    getSimulatorStateAction({ gymSlug: gym.slug, phone: phoneNumber })
      .then((res) => {
        if (active && res.success && res.data) {
          setDbState(res.data);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [gym.slug, phoneNumber]);

  const handleSendMessage = React.useCallback(
    (textToSend: string) => {
      const trimmed = textToSend.trim();
      if (!trimmed || isPending) return;

      const userMessage: ChatMessage = {
        id: `user_${messageCounterRef.current++}`,
        sender: "customer",
        text: trimmed,
        timestamp: "Now",
      };

      setMessages((prev) => [...prev, userMessage]);
      setInputText("");
      setErrorBanner(null);

      startTransition(async () => {
        const res = await sendSimulatorMessageAction({
          gymSlug: gym.slug,
          phone: phoneNumber,
          text: trimmed,
        });

        if (res.success && res.result) {
          const outbound = res.result.messages || [];
          const botMessages: ChatMessage[] = outbound.map((msg, idx) => ({
            id: `bot_${messageCounterRef.current++}_${idx}`,
            sender: "bot",
            text: msg.text,
            quickReplies: msg.quickReplies,
            timestamp: "Now",
          }));

          setMessages((prev) => [...prev, ...botMessages]);
          await refreshDbState();
        } else {
          setErrorBanner(res.error || "Failed to process message in conversation engine.");
        }
      });
    },
    [gym.slug, isPending, phoneNumber, refreshDbState]
  );

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    handleSendMessage(inputText);
  };

  const handleResetSession = () => {
    if (isPending) return;
    startTransition(async () => {
      const res = await resetSimulatorConversationAction({
        gymSlug: gym.slug,
        phone: phoneNumber,
      });
      if (res.success) {
        setMessages([]);
        setErrorBanner(null);
        await refreshDbState();
      } else {
        setErrorBanner(res.error || "Failed to reset session.");
      }
    });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      {/* LEFT COLUMN: Virtual Smartphone Mockup */}
      <div className="lg:col-span-5 flex justify-center">
        <div className="w-full max-w-[360px] rounded-[48px] border-[10px] border-zinc-950 bg-zinc-950 shadow-2xl overflow-hidden p-1">
          {/* Phone Screen Container */}
          <div className="flex flex-col h-[650px] w-full rounded-[38px] bg-zinc-100 overflow-hidden relative">
            {/* Dynamic Island / Speaker Notch */}
            <div className="absolute top-2 left-1/2 -translate-x-1/2 h-4 w-28 bg-zinc-950 rounded-full z-20 flex items-center justify-end px-2">
              <span className="h-2 w-2 rounded-full bg-zinc-800" />
            </div>

            {/* WhatsApp Chat Header */}
            <div className="pt-8 pb-2.5 px-3 bg-zinc-950 text-white flex items-center justify-between z-10 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="relative">
                  <div className="h-8 w-8 rounded-full bg-zinc-800 border border-zinc-700 flex items-center justify-center font-bold text-white text-[11px]">
                    {gym.name.slice(0, 2).toUpperCase()}
                  </div>
                  <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-zinc-950" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold leading-tight text-white">
                    {gym.name}
                  </p>
                  <p className="text-[10px] text-zinc-400 leading-tight">
                    WhatsApp Business • Online
                  </p>
                </div>
              </div>
            </div>

            {/* WhatsApp Chat Area */}
            <div className="flex-1 overflow-y-auto p-3 space-y-3 bg-[#f4f4f5]/60">
              {/* Preview Notice Banner */}
              <div className="rounded-lg bg-zinc-200/70 p-2 text-center text-[10px] text-zinc-600 font-medium leading-relaxed">
                🔒 Preview mode: Test your automated conversational flow.
              </div>

              {messages.length === 0 && (
                <div className="flex flex-col items-center justify-center py-10 px-2 text-center space-y-3">
                  <div className="h-10 w-10 rounded-full bg-zinc-200/80 flex items-center justify-center text-zinc-600">
                    <MessageSquare className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-zinc-800">
                      {gym.name} WhatsApp Concierge
                    </p>
                    <p className="text-[11px] text-zinc-500 mt-0.5">
                      Send a message or select an action to begin.
                    </p>
                  </div>
                  <div className="flex flex-wrap justify-center gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => handleSendMessage("Hi")}
                      disabled={isPending}
                      className="rounded-full border border-zinc-300 bg-white px-3 py-1 text-xs font-medium text-zinc-800 hover:bg-zinc-50 active:scale-95 transition-all shadow-2xs cursor-pointer"
                    >
                      👋 Say &quot;Hi&quot;
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSendMessage("View Membership Plans")}
                      disabled={isPending}
                      className="rounded-full border border-zinc-300 bg-white px-3 py-1 text-xs font-medium text-zinc-800 hover:bg-zinc-50 active:scale-95 transition-all shadow-2xs cursor-pointer"
                    >
                      📋 View Plans
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSendMessage("Book a Free Trial")}
                      disabled={isPending}
                      className="rounded-full border border-zinc-300 bg-white px-3 py-1 text-xs font-medium text-zinc-800 hover:bg-zinc-50 active:scale-95 transition-all shadow-2xs cursor-pointer"
                    >
                      🏋️ Book Free Trial
                    </button>
                  </div>
                </div>
              )}

              {messages.map((msg) => {
                const isUser = msg.sender === "customer";
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-3 py-2 text-xs leading-relaxed shadow-xs ${
                        isUser
                          ? "bg-zinc-950 text-white rounded-br-xs"
                          : "bg-white text-zinc-900 border border-zinc-200/80 rounded-bl-xs"
                      }`}
                    >
                      <p className="whitespace-pre-wrap">{msg.text}</p>
                      <div
                        className={`mt-1 flex items-center justify-end gap-1 text-[9px] ${
                          isUser ? "text-zinc-400" : "text-zinc-400"
                        }`}
                      >
                        <span>{msg.timestamp}</span>
                        {isUser && <CheckCheck className="h-3 w-3 text-zinc-300" />}
                      </div>
                    </div>

                    {/* Quick Reply Pills */}
                    {!isUser && msg.quickReplies && msg.quickReplies.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1 max-w-[90%]">
                        {msg.quickReplies.map((reply, i) => (
                          <button
                            key={i}
                            onClick={() => handleSendMessage(reply)}
                            disabled={isPending}
                            className="rounded-full border border-zinc-300 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-800 shadow-2xs hover:bg-zinc-50 active:scale-95 transition"
                          >
                            {reply}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}

              {isPending && (
                <div className="flex items-center gap-1.5 text-zinc-400 text-[11px] pl-1">
                  <span className="inline-block h-1.5 w-1.5 rounded-full bg-zinc-400 animate-pulse" />
                  <span className="inline-block h-1.5 w-1.5 rounded-full bg-zinc-400 animate-pulse delay-75" />
                  <span className="inline-block h-1.5 w-1.5 rounded-full bg-zinc-400 animate-pulse delay-150" />
                  <span className="ml-1 text-[10px] text-zinc-500 font-mono">Assistant typing...</span>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>

            {/* Input Bar */}
            <form
              onSubmit={handleFormSubmit}
              className="p-2 bg-white border-t border-zinc-200 flex items-center gap-1.5 shrink-0"
            >
              <Input
                type="text"
                placeholder="Type a message..."
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                disabled={isPending}
                className="h-9 text-xs rounded-full bg-zinc-50 border-zinc-200 px-3.5 focus-visible:ring-zinc-950"
              />
              <Button
                type="submit"
                size="icon"
                disabled={!inputText.trim() || isPending}
                className="h-9 w-9 rounded-full bg-zinc-950 text-white shrink-0 hover:bg-zinc-800"
              >
                <Send className="h-4 w-4" />
              </Button>
            </form>
          </div>
        </div>
      </div>

      {/* RIGHT COLUMN: Interactive Controls & Live Session Inspector */}
      <div className="lg:col-span-7 space-y-6">
        {/* Banner */}
        <div className="rounded-lg border border-zinc-200 bg-white p-4 shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
              <h3 className="text-xs font-bold text-zinc-950 uppercase tracking-wider">
                WhatsApp Concierge Preview
              </h3>
            </div>
          </div>
          <p className="text-xs text-zinc-600 leading-relaxed">
            Test the live qualification flow exactly as prospects will experience it on WhatsApp.
            Review lead priority scoring, customer questionnaire responses, and trial session bookings.
          </p>
        </div>

        {errorBanner && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            {errorBanner}
          </div>
        )}

        {/* Quick Test Triggers */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
              Quick Test Triggers
            </h4>
            <Button
              variant="outline"
              size="xs"
              onClick={handleResetSession}
              disabled={isPending}
              className="h-7 text-xs border-zinc-200 hover:bg-zinc-100"
            >
              <RotateCcw className="h-3 w-3 mr-1" />
              Reset Conversation
            </Button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleSendMessage("Hi")}
              disabled={isPending}
              className="h-8 text-xs border-zinc-200 bg-white hover:bg-zinc-50 font-medium cursor-pointer"
            >
              Say &quot;Hi&quot;
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleSendMessage("I am interested in weight loss and muscle gain")}
              disabled={isPending}
              className="h-8 text-xs border-zinc-200 bg-white hover:bg-zinc-50 font-medium cursor-pointer"
            >
              Fitness Goals
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleSendMessage("View Membership Plans")}
              disabled={isPending}
              className="h-8 text-xs border-zinc-200 bg-white hover:bg-zinc-50 font-medium cursor-pointer"
            >
              Ask Pricing
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleSendMessage("Book a Free Trial")}
              disabled={isPending}
              className="h-8 text-xs border-zinc-200 bg-white hover:bg-zinc-50 font-medium cursor-pointer"
            >
              Book Trial
            </Button>
          </div>
        </div>

        {/* Test Phone Config */}
        <div className="rounded-lg border border-zinc-200 bg-white p-4 space-y-3 shadow-xs">
          <div className="flex items-center justify-between">
            <Label className="text-xs font-semibold text-zinc-950">
              Customer Mobile Number
            </Label>
            <Button
              variant="ghost"
              size="xs"
              onClick={refreshDbState}
              className="h-6 text-[11px] text-zinc-500 hover:text-zinc-900"
            >
              <RefreshCw className="h-3 w-3 mr-1" />
              Refresh Details
            </Button>
          </div>
          <div className="flex items-center gap-2">
            <Input
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)}
              className="h-8 text-xs font-mono bg-zinc-50 border-zinc-200"
            />
          </div>
          <p className="text-[11px] text-zinc-400">
            Change this phone number to test separate customer conversation journeys.
          </p>
        </div>

        {/* Live Session Lead Record */}
        <Card className="border-zinc-200 shadow-xs bg-white">
          <CardHeader className="p-4 pb-2 border-b border-zinc-100 flex flex-row items-center justify-between">
            <CardTitle className="text-xs font-bold uppercase tracking-wider text-zinc-700">
              Customer Lead Record
            </CardTitle>
            {dbState?.lead && (
              <Button asChild variant="outline" size="xs" className="h-6 text-[10px] border-zinc-200">
                <Link href="/clients">
                  View in Clients
                  <ArrowRight className="h-3 w-3 ml-1" />
                </Link>
              </Button>
            )}
          </CardHeader>
          <CardContent className="p-4 space-y-4">
            {!dbState?.lead ? (
              <div className="py-6 text-center text-xs text-zinc-400">
                No enquiry recorded yet for {phoneNumber}. Send a message on the left to start!
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                  <div className="rounded bg-zinc-50 p-2.5 border border-zinc-100">
                    <span className="text-[10px] text-zinc-400 block font-mono">Lead Status</span>
                    <Badge variant="outline" className="mt-1 text-[10px] bg-white border-zinc-200 font-semibold">
                      {getLeadStatusLabel(dbState.lead.status)}
                    </Badge>
                  </div>
                  <div className="rounded bg-zinc-50 p-2.5 border border-zinc-100">
                    <span className="text-[10px] text-zinc-400 block font-mono">Lead Priority</span>
                    {(() => {
                      const eff = dbState.lead.priorityOverride || dbState.lead.calculatedPriority;
                      const style = getPriorityBadgeStyle(eff);
                      return (
                        <Badge
                          variant="outline"
                          style={{
                            backgroundColor: style.bg,
                            color: style.text,
                            borderColor: style.border,
                          }}
                          className={`mt-1 text-[10px] font-medium border ${style.className}`}
                        >
                          {style.label}
                        </Badge>
                      );
                    })()}
                  </div>
                  <div className="rounded bg-zinc-50 p-2.5 border border-zinc-100">
                    <span className="text-[10px] text-zinc-400 block font-mono">Trial Appointment</span>
                    <span className="mt-1 block font-medium text-zinc-800">
                      {dbState.trialRequests && dbState.trialRequests.length > 0
                        ? dbState.trialRequests[0].status.replace(/_/g, " ")
                        : "None Booked"}
                    </span>
                  </div>
                </div>

                {/* Collected Questionnaire Answers */}
                <div className="space-y-1.5">
                  <span className="text-[11px] font-semibold text-zinc-700 block">
                    Customer Questionnaire Answers:
                  </span>
                  {dbState.answers && dbState.answers.length > 0 ? (
                    <div className="rounded border border-zinc-100 bg-zinc-50/50 divide-y divide-zinc-100 text-xs">
                      {dbState.answers.map((ans, i) => (
                        <div key={i} className="p-2 flex items-center justify-between">
                          <span className="text-zinc-500 font-medium text-[11px] capitalize">
                            {ans.questionKey.replace(/_/g, " ")}
                          </span>
                          <span className="font-semibold text-zinc-950">
                            {typeof ans.value === "string" ? ans.value : JSON.stringify(ans.value)}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-zinc-400 italic">
                      Answers will appear here as questions are completed.
                    </p>
                  )}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
