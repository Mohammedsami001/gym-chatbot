"use client";

import { useState, useEffect, useRef, useTransition, useId, useCallback } from "react";
import Link from "next/link";
import {
  sendSimulatorMessageAction,
  getSimulatorStateAction,
  type SimulatorStateResult,
} from "./actions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { RefreshCw, Zap, RotateCcw, Send, Dumbbell, ShieldCheck } from "lucide-react";

interface ChatMessage {
  id: string;
  sender: "customer" | "bot";
  text: string;
  quickReplies?: string[];
  timestamp: string;
  isIdempotentReplay?: boolean;
}

interface ChatbotSimulatorProps {
  gyms: Array<{ id: string; name: string; slug: string }>;
  defaultGymSlug: string;
  defaultPhone: string;
}

export function ChatbotSimulator({
  gyms,
  defaultGymSlug,
  defaultPhone,
}: ChatbotSimulatorProps) {
  const [selectedGymSlug, setSelectedGymSlug] = useState<string>(defaultGymSlug);
  const [phoneInput, setPhoneInput] = useState<string>(defaultPhone);
  const [inputText, setInputText] = useState<string>("");
  const [isPending, startTransition] = useTransition();

  // Chat message history in local component state
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "sys_init",
      sender: "bot",
      text: "👋 Welcome to the GymFlow Chatbot Simulator.\n\nType Hi, Hello, or tap one of the quick options below to start an enquiry as a prospective customer.",
      quickReplies: ["Hi", "View Plans", "START OVER"],
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    },
  ]);
  const [dbState, setDbState] = useState<SimulatorStateResult | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  // Idempotency test helper
  const [lastMessageId, setLastMessageId] = useState<string | null>(null);
  const [lastMessageText, setLastMessageText] = useState<string>("");

  const chatEndRef = useRef<HTMLDivElement>(null);
  const gymSelectId = useId();
  const phoneInputId = useId();

  // Load state on mount or when gym/phone changes
  const loadState = useCallback(async (slug = selectedGymSlug, phone = phoneInput) => {
    const res = await getSimulatorStateAction({ gymSlug: slug, phone });
    if (res.success && res.data) {
      setDbState(res.data);
    }
  }, [selectedGymSlug, phoneInput]);

  useEffect(() => {
    let isCancelled = false;
    getSimulatorStateAction({ gymSlug: selectedGymSlug, phone: phoneInput }).then((res) => {
      if (!isCancelled && res.success && res.data) {
        setDbState(res.data);
      }
    });
    return () => {
      isCancelled = true;
    };
  }, [selectedGymSlug, phoneInput]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleSendMessage = (textToSend?: string, duplicateId?: string) => {
    const text = (textToSend || inputText).trim();
    if (!text && !duplicateId) return;

    setErrorBanner(null);
    const msgId = duplicateId || `sim_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

    if (!duplicateId) {
      setLastMessageId(msgId);
      setLastMessageText(text);
    }

    const timeStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

    // Append customer message to local chat
    const customerMsg: ChatMessage = {
      id: msgId,
      sender: "customer",
      text: duplicateId ? `[Duplicate Retransmit] ${text}` : text,
      timestamp: timeStr,
    };

    setMessages((prev) => [...prev, customerMsg]);
    if (!textToSend) setInputText("");

    startTransition(async () => {
      const res = await sendSimulatorMessageAction({
        gymSlug: selectedGymSlug,
        phone: phoneInput,
        text,
        simulateDuplicateMessageId: msgId,
      });

      if (res.success && res.result) {
        const botMessages: ChatMessage[] = res.result.messages.map((m, i) => ({
          id: `bot_${Date.now()}_${i}`,
          sender: "bot",
          text: m.text,
          quickReplies: m.quickReplies,
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          isIdempotentReplay: res.result?.isIdempotentReplay,
        }));

        setMessages((prev) => [...prev, ...botMessages]);
        await loadState(selectedGymSlug, phoneInput);
      } else {
        setErrorBanner(res.error || "Failed to process message.");
      }
    });
  };

  const handleSimulateDuplicate = () => {
    if (!lastMessageId || !lastMessageText) {
      alert("Send a message first before testing duplicate delivery.");
      return;
    }
    // Re-send with the exact same message ID
    handleSendMessage(lastMessageText, lastMessageId);
  };

  const handleResetSession = () => {
    handleSendMessage("START OVER");
  };

  const selectedGym = gyms.find((g) => g.slug === selectedGymSlug) || gyms[0];

  return (
    <div className="flex flex-col min-h-screen bg-zinc-50/50 text-zinc-950">
      {/* Dev Environment Notice Bar */}
      <div className="border-b border-zinc-200 bg-zinc-100/80 px-4 py-2 text-center text-xs font-medium text-zinc-700 flex items-center justify-center gap-2">
        <span className="inline-block h-2 w-2 rounded-full bg-zinc-950" />
        <span>
          <strong>Local Development Simulator</strong> — Executes server-side conversation engine, database models, and lead scoring. Zero external WhatsApp messages sent.
        </span>
      </div>

      {/* Main App Navigation Bar */}
      <header className="border-b border-zinc-200 bg-white px-4 py-3 sm:px-6">
        <div className="mx-auto max-w-7xl flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="flex h-9 w-9 items-center justify-center rounded-lg bg-zinc-950 text-white font-bold text-xs"
            >
              <Dumbbell className="h-4 w-4 text-white" />
            </Link>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs uppercase tracking-wider text-zinc-500 font-semibold">
                  GymFlow Engine
                </span>
                <Badge variant="outline" className="text-[10px] font-mono border-zinc-200 text-zinc-700">
                  {selectedGym.name}
                </Badge>
              </div>
              <h1 className="text-sm font-semibold text-zinc-950">
                WhatsApp Chatbot Simulator
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Button asChild variant="ghost" size="sm" className="text-xs text-zinc-600 hover:text-zinc-950">
              <Link href="/">Dashboard</Link>
            </Button>
            <Button asChild variant="ghost" size="sm" className="text-xs text-zinc-600 hover:text-zinc-950">
              <Link href="/leads">Leads</Link>
            </Button>
            <Button asChild variant="ghost" size="sm" className="text-xs text-zinc-600 hover:text-zinc-950">
              <Link href="/trials">Trials</Link>
            </Button>
            <Button asChild variant="ghost" size="sm" className="text-xs text-zinc-600 hover:text-zinc-950">
              <Link href="/chatbot-setup">Chatbot Setup</Link>
            </Button>
          </div>
        </div>
      </header>

      {/* Workspace Control Bar */}
      <div className="border-b border-zinc-200 bg-white/70 px-4 py-2.5 sm:px-6">
        <div className="mx-auto max-w-7xl flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2">
              <label htmlFor={gymSelectId} className="text-zinc-500 font-medium">Gym Workspace:</label>
              <select
                id={gymSelectId}
                value={selectedGymSlug}
                onChange={(e) => {
                  setSelectedGymSlug(e.target.value);
                  setMessages([]);
                }}
                className="h-8 rounded-md border border-zinc-200 bg-white px-2.5 py-1 text-xs text-zinc-900 focus:border-zinc-950 focus:outline-hidden"
              >
                {gyms.map((g) => (
                  <option key={g.slug} value={g.slug}>
                    {g.name} ({g.slug})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor={phoneInputId} className="text-zinc-500 font-medium">Customer Phone:</label>
              <Input
                id={phoneInputId}
                type="text"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder="+15550009999"
                className="h-8 w-36 text-xs font-mono border-zinc-200 bg-white"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => loadState(selectedGymSlug, phoneInput)}
                className="h-8 px-2 text-xs border-zinc-200 bg-white hover:bg-zinc-50"
                title="Sync state from database"
              >
                <RefreshCw className="h-3 w-3 mr-1" />
                Sync
              </Button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleSimulateDuplicate}
              disabled={!lastMessageId || isPending}
              className="h-8 text-xs border-zinc-200 text-zinc-800 hover:bg-zinc-100"
              title="Test idempotency by re-submitting with duplicate providerMessageId"
            >
              <Zap className="h-3 w-3 mr-1" />
              Test Duplicate Delivery
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleResetSession}
              disabled={isPending}
              className="h-8 text-xs border-zinc-200 text-zinc-700 hover:bg-zinc-100"
            >
              <RotateCcw className="h-3 w-3 mr-1" />
              Reset Session
            </Button>
          </div>
        </div>
      </div>

      {errorBanner && (
        <div className="border-b border-zinc-200 bg-zinc-100 px-4 py-2 text-xs text-zinc-800 text-center font-medium">
          {errorBanner}
        </div>
      )}

      {/* Main Grid: Chat Screen (Left/Center) + Live Inspector (Right) */}
      <div className="flex-1 mx-auto max-w-7xl w-full p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Chat Phone Container */}
        <div className="lg:col-span-7 flex flex-col h-[750px] rounded-xl border border-zinc-200 bg-white shadow-xs overflow-hidden">
          {/* Chat WhatsApp Top Bar */}
          <div className="flex items-center justify-between border-b border-zinc-100 bg-zinc-50/50 px-4 py-3">
            <div className="flex items-center gap-3">
              <div className="relative">
                <div className="h-9 w-9 rounded-full bg-zinc-950 flex items-center justify-center font-bold text-white text-xs">
                  {selectedGym.name.slice(0, 2).toUpperCase()}
                </div>
                <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-zinc-950 ring-2 ring-white" />
              </div>
              <div>
                <p className="text-sm font-semibold text-zinc-950">{selectedGym.name}</p>
                <p className="text-[11px] text-zinc-500">
                  {dbState?.session
                    ? `Session active · Questionnaire v${dbState.session.versionNumber || 1}`
                    : "Verified Gym Concierge"}
                </p>
              </div>
            </div>

            <div className="text-right">
              <Badge variant="outline" className="border-zinc-200 text-zinc-700 text-[10px] font-mono">
                Active
              </Badge>
            </div>
          </div>

          {/* Messages Flow Area */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-zinc-50/30">
            {messages.map((m) => {
              const isCustomer = m.sender === "customer";
              return (
                <div
                  key={m.id}
                  className={`flex flex-col ${isCustomer ? "items-end" : "items-start"}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-xs sm:text-sm whitespace-pre-wrap leading-relaxed shadow-xs ${
                      isCustomer
                        ? "bg-zinc-950 text-white rounded-br-xs"
                        : "bg-white text-zinc-900 rounded-bl-xs border border-zinc-200"
                    }`}
                  >
                    {m.text}
                    {m.isIdempotentReplay && (
                      <div className="mt-1.5 pt-1 border-t border-zinc-200 text-[10px] text-zinc-400 font-mono flex items-center gap-1">
                        <ShieldCheck className="h-3 w-3" />
                        <span>Idempotent Replay (0 duplicate writes)</span>
                      </div>
                    )}
                  </div>
                  <span className="mt-1 px-1 text-[10px] text-zinc-400 font-mono">
                    {m.timestamp}
                  </span>

                  {/* Quick Replies chips */}
                  {m.quickReplies && m.quickReplies.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5 max-w-[90%]">
                      {m.quickReplies.map((qr, qIdx) => (
                        <button
                          key={qIdx}
                          type="button"
                          onClick={() => handleSendMessage(qr)}
                          disabled={isPending}
                          className="rounded-full border border-zinc-300 bg-white px-3 py-1 text-xs font-medium text-zinc-800 hover:bg-zinc-100 hover:border-zinc-400 transition-colors disabled:opacity-40"
                        >
                          {qr}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
            <div ref={chatEndRef} />
          </div>

          {/* Quick Actions Shortcuts Toolbar */}
          <div className="border-t border-zinc-100 bg-zinc-50 px-3 py-2 flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="text-zinc-400 font-mono text-[10px]">Shortcuts:</span>
            {["BACK", "START OVER", "PLANS", "JOIN", "TRIAL", "DELETE"].map((cmd) => (
              <button
                key={cmd}
                type="button"
                onClick={() => handleSendMessage(cmd)}
                className="rounded-md border border-zinc-200 bg-white px-2 py-0.5 text-zinc-700 hover:bg-zinc-100 font-mono text-[10px] transition"
              >
                {cmd}
              </button>
            ))}
          </div>

          {/* Chat Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendMessage();
            }}
            className="border-t border-zinc-200 bg-white p-3 flex items-center gap-2"
          >
            <Input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="Type your message as a customer..."
              disabled={isPending}
              className="flex-1 text-xs sm:text-sm border-zinc-200 bg-white focus-visible:ring-zinc-950"
            />
            <Button
              type="submit"
              disabled={isPending || !inputText.trim()}
              className="bg-zinc-950 text-white hover:bg-zinc-800 text-xs font-medium shadow-none px-4"
            >
              <Send className="h-3.5 w-3.5 mr-1" />
              {isPending ? "Sending..." : "Send"}
            </Button>
          </form>
        </div>

        {/* Live Database Inspector Panel */}
        <div className="lg:col-span-5 flex flex-col h-[750px] rounded-xl border border-zinc-200 bg-white p-5 shadow-xs overflow-y-auto space-y-4">
          <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Live Database Inspector
            </h2>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => loadState(selectedGymSlug, phoneInput)}
              className="text-xs text-zinc-600 hover:text-zinc-950"
            >
              <RefreshCw className="h-3 w-3 mr-1" />
              Refresh
            </Button>
          </div>

          {/* Customer & Lead Card */}
          <Card className="border-zinc-200 bg-zinc-50/50 shadow-none">
            <CardHeader className="p-3 pb-2 flex flex-row items-center justify-between">
              <CardTitle className="text-xs font-semibold text-zinc-900">Customer &amp; Lead</CardTitle>
              {dbState?.lead && (
                <Badge variant="outline" className="border-zinc-300 font-mono text-[10px]">
                  {dbState.lead.status}
                </Badge>
              )}
            </CardHeader>
            <CardContent className="p-3 pt-0 text-xs">
              {dbState?.customer ? (
                <div className="space-y-1 text-zinc-600">
                  <p>
                    Name: <span className="text-zinc-950 font-medium">{dbState.customer.name || "—"}</span>
                  </p>
                  <p>
                    Phone: <span className="font-mono text-zinc-950">{dbState.customer.phoneE164}</span>
                  </p>
                  <p>
                    Age / Gender:{" "}
                    <span className="text-zinc-950">
                      {dbState.customer.age ?? "—"} / {dbState.customer.gender ?? "—"}
                    </span>
                  </p>
                  <p>
                    Priority:{" "}
                    <span className="font-semibold text-zinc-950 font-mono">
                      {dbState.lead?.priorityOverride ?? dbState.lead?.calculatedPriority ?? "—"}
                    </span>
                  </p>
                </div>
              ) : (
                <p className="text-zinc-400 italic">No customer created yet for this phone number.</p>
              )}
            </CardContent>
          </Card>

          {/* Active Session Card */}
          <Card className="border-zinc-200 bg-zinc-50/50 shadow-none">
            <CardHeader className="p-3 pb-2 flex flex-row items-center justify-between">
              <CardTitle className="text-xs font-semibold text-zinc-900">Enquiry Session</CardTitle>
              {dbState?.session && (
                <Badge variant="outline" className="border-zinc-300 font-mono text-[10px]">
                  {dbState.session.status}
                </Badge>
              )}
            </CardHeader>
            <CardContent className="p-3 pt-0 text-xs">
              {dbState?.session ? (
                <div className="space-y-1 text-zinc-600">
                  <p>
                    Session ID: <span className="font-mono text-[10px] text-zinc-700">{dbState.session.id}</span>
                  </p>
                  <p>
                    Questionnaire Version:{" "}
                    <span className="text-zinc-950 font-medium">
                      v{dbState.session.versionNumber || "—"} (Immutable)
                    </span>
                  </p>
                  <p>
                    Current Question:{" "}
                    <span className="font-mono text-zinc-950 font-semibold">
                      {dbState.session.currentQuestionKey || "(Completed)"}
                    </span>
                  </p>
                </div>
              ) : (
                <p className="text-zinc-400 italic">No session started yet.</p>
              )}
            </CardContent>
          </Card>

          {/* Current Answers Ledger */}
          <Card className="border-zinc-200 bg-zinc-50/50 shadow-none flex-1">
            <CardHeader className="p-3 pb-2">
              <CardTitle className="text-xs font-semibold text-zinc-900">
                Current Answers ({dbState?.answers.length || 0})
              </CardTitle>
            </CardHeader>
            <CardContent className="p-3 pt-0 text-xs">
              {dbState?.answers && dbState.answers.length > 0 ? (
                <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                  {dbState.answers.map((a) => (
                    <div
                      key={a.questionKey}
                      className="rounded-md bg-white p-2 border border-zinc-200 flex items-start justify-between gap-2"
                    >
                      <div>
                        <p className="font-mono font-semibold text-zinc-900">{a.questionKey}</p>
                        <p className="text-zinc-700 font-medium mt-0.5">
                          {Array.isArray(a.value) ? a.value.join(", ") : String(a.value)}
                        </p>
                      </div>
                      <Badge variant="outline" className="text-[10px] font-mono border-zinc-200 text-zinc-500">
                        rev {a.revision}
                      </Badge>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-zinc-400 italic">No answers recorded yet.</p>
              )}
            </CardContent>
          </Card>

          {/* Recommendation Snapshot Card */}
          {dbState?.recommendation && (
            <Card className="border-zinc-300 bg-zinc-100/50 shadow-none">
              <CardHeader className="p-3 pb-1 flex flex-row items-center justify-between">
                <CardTitle className="text-xs font-semibold text-zinc-950">Recommended Plan</CardTitle>
                <Badge variant="outline" className="border-zinc-300 text-zinc-800 text-[10px]">
                  {dbState.recommendation.isExactMatch ? "Exact Match" : "Closest Fit"}
                </Badge>
              </CardHeader>
              <CardContent className="p-3 pt-1 text-xs">
                <p className="text-sm font-bold text-zinc-950">
                  {dbState.recommendation.planName} (₹{dbState.recommendation.price})
                </p>
                <p className="text-zinc-600 mt-1">{dbState.recommendation.reason}</p>
              </CardContent>
            </Card>
          )}

          {/* Trial Requests Card */}
          {dbState?.trialRequests && dbState.trialRequests.length > 0 && (
            <Card className="border-zinc-300 bg-zinc-100/50 shadow-none">
              <CardHeader className="p-3 pb-1">
                <CardTitle className="text-xs font-semibold text-zinc-950">Registered Trial Pass</CardTitle>
              </CardHeader>
              <CardContent className="p-3 pt-1 text-xs space-y-1.5">
                {dbState.trialRequests.map((tr) => (
                  <div key={tr.id} className="text-zinc-700 text-[11px]">
                    <p>
                      Slot:{" "}
                      <span className="font-medium text-zinc-950">
                        {new Date(tr.requestedFor).toLocaleString()}
                      </span>
                    </p>
                    <p>
                      Status:{" "}
                      <span className="font-semibold text-zinc-950 font-mono">{tr.status}</span> ·{" "}
                      {tr.notes || "Pending staff confirmation"}
                    </p>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
