"use client";

import { useState, useEffect, useRef, useTransition, useId, useCallback } from "react";
import Link from "next/link";
import {
  sendSimulatorMessageAction,
  getSimulatorStateAction,
  type SimulatorStateResult,
} from "./actions";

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
      text: "👋 Welcome to the *GymFlow Chatbot Simulator*!\n\nType *Hi*, *Hello*, or click a quick command below to begin an enquiry as a prospective customer.",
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
    <div className="flex flex-col min-h-screen">
      {/* Dev Environment Notice Bar */}
      <div className="bg-amber-500/10 border-b border-amber-500/20 px-4 py-2 text-center text-xs font-medium text-amber-300 flex items-center justify-center gap-2">
        <span className="inline-block h-2 w-2 rounded-full bg-amber-400 animate-pulse" />
        <span>
          <strong>Local Development Simulator</strong> — Executes real server-side conversation engine, database models, and lead scoring. No real WhatsApp messages are sent.
        </span>
      </div>

      {/* Main App Navigation Bar */}
      <header className="border-b border-zinc-800 bg-zinc-900/60 backdrop-blur-md px-4 py-3 sm:px-6">
        <div className="mx-auto max-w-7xl flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500 text-black font-black text-sm shadow-md shadow-emerald-500/20"
            >
              GF
            </Link>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs uppercase tracking-widest text-zinc-400 font-semibold">
                  GymFlow Engine
                </span>
                <span className="rounded bg-zinc-800 px-2 py-0.5 text-[10px] font-mono text-zinc-300 border border-zinc-700">
                  {selectedGym.name}
                </span>
              </div>
              <h1 className="text-base font-semibold text-zinc-100">
                WhatsApp Chatbot Simulator
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/"
              className="rounded-lg border border-zinc-700 bg-zinc-800/80 px-3 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-700 hover:text-white transition"
            >
              Dashboard
            </Link>
            <Link
              href="/leads"
              className="rounded-lg border border-zinc-700 bg-zinc-800/80 px-3 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-700 hover:text-white transition"
            >
              Leads
            </Link>
            <Link
              href="/trials"
              className="rounded-lg border border-zinc-700 bg-zinc-800/80 px-3 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-700 hover:text-white transition"
            >
              Trials
            </Link>
            <Link
              href="/chatbot-setup"
              className="rounded-lg border border-zinc-700 bg-zinc-800/80 px-3 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-700 hover:text-white transition"
            >
              Chatbot Setup
            </Link>
          </div>
        </div>
      </header>

      {/* Workspace Control Bar */}
      <div className="border-b border-zinc-800/80 bg-zinc-900/30 px-4 py-2.5 sm:px-6">
        <div className="mx-auto max-w-7xl flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2">
              <label htmlFor={gymSelectId} className="text-zinc-400 font-medium">Gym Workspace:</label>
              <select
                id={gymSelectId}
                value={selectedGymSlug}
                onChange={(e) => {
                  setSelectedGymSlug(e.target.value);
                  setMessages([]);
                }}
                className="rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs text-zinc-100 focus:border-emerald-500 focus:outline-hidden"
              >
                {gyms.map((g) => (
                  <option key={g.slug} value={g.slug}>
                    {g.name} ({g.slug})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor={phoneInputId} className="text-zinc-400 font-medium">Customer Phone:</label>
              <input
                id={phoneInputId}
                type="text"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder="+15550009999"
                className="w-36 rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs font-mono text-zinc-100 focus:border-emerald-500 focus:outline-hidden"
              />
              <button
                type="button"
                onClick={() => loadState(selectedGymSlug, phoneInput)}
                className="rounded-lg border border-zinc-700 bg-zinc-800 px-2 py-1 text-xs text-zinc-300 hover:bg-zinc-700"
                title="Sync state from database"
              >
                Sync
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSimulateDuplicate}
              disabled={!lastMessageId || isPending}
              className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-amber-300 hover:bg-amber-500/20 transition disabled:opacity-40"
              title="Test idempotency by re-submitting with duplicate providerMessageId"
            >
              ⚡ Test Duplicate Delivery (Idempotency)
            </button>

            <button
              type="button"
              onClick={handleResetSession}
              disabled={isPending}
              className="rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-zinc-300 hover:bg-zinc-700 transition disabled:opacity-40"
            >
              ↺ Reset / Start Over
            </button>
          </div>
        </div>
      </div>

      {errorBanner && (
        <div className="bg-red-500/10 border-b border-red-500/20 px-4 py-2 text-xs text-red-400 text-center">
          {errorBanner}
        </div>
      )}

      {/* Main Grid: Chat Screen (Left/Center) + Live Inspector (Right) */}
      <div className="flex-1 mx-auto max-w-7xl w-full p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Chat Phone Container */}
        <div className="lg:col-span-7 flex flex-col h-[750px] rounded-2xl border border-zinc-800 bg-zinc-900 shadow-xl overflow-hidden">
          {/* Chat WhatsApp Top Bar */}
          <div className="flex items-center justify-between border-b border-zinc-800 bg-zinc-950/80 px-4 py-3">
            <div className="flex items-center gap-3">
              <div className="relative">
                <div className="h-9 w-9 rounded-full bg-emerald-600 flex items-center justify-center font-bold text-white text-xs">
                  {selectedGym.name.slice(0, 2).toUpperCase()}
                </div>
                <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-zinc-950" />
              </div>
              <div>
                <p className="text-sm font-semibold text-zinc-100">{selectedGym.name}</p>
                <p className="text-[11px] text-zinc-400">
                  {dbState?.session
                    ? `Session active · Questionnaire v${dbState.session.versionNumber || 1}`
                    : "Verified GymFlow Concierge"}
                </p>
              </div>
            </div>

            <div className="text-right">
              <span className="inline-flex items-center rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-400 border border-emerald-500/20">
                Online
              </span>
            </div>
          </div>

          {/* Messages Flow Area */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-zinc-950/40">
            {messages.map((m) => {
              const isCustomer = m.sender === "customer";
              return (
                <div
                  key={m.id}
                  className={`flex flex-col ${isCustomer ? "items-end" : "items-start"}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-xs sm:text-sm whitespace-pre-wrap leading-relaxed shadow-sm ${
                      isCustomer
                        ? "bg-emerald-600 text-white rounded-br-xs"
                        : "bg-zinc-800 text-zinc-100 rounded-bl-xs border border-zinc-700/60"
                    }`}
                  >
                    {m.text}
                    {m.isIdempotentReplay && (
                      <div className="mt-1.5 pt-1 border-t border-zinc-700/60 text-[10px] text-amber-300 font-mono flex items-center gap-1">
                        <span>⚡ Idempotent Replay (0 duplicate DB writes)</span>
                      </div>
                    )}
                  </div>
                  <span className="mt-1 px-1 text-[10px] text-zinc-500 font-mono">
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
                          className="rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20 transition disabled:opacity-40"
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
          <div className="border-t border-zinc-800/80 bg-zinc-900/90 px-3 py-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="text-zinc-500 font-mono text-[10px]">Shortcuts:</span>
            <button
              type="button"
              onClick={() => handleSendMessage("BACK")}
              className="rounded bg-zinc-800 px-2 py-0.5 text-zinc-300 hover:bg-zinc-700"
            >
              BACK
            </button>
            <button
              type="button"
              onClick={() => handleSendMessage("START OVER")}
              className="rounded bg-zinc-800 px-2 py-0.5 text-zinc-300 hover:bg-zinc-700"
            >
              START OVER
            </button>
            <button
              type="button"
              onClick={() => handleSendMessage("PLANS")}
              className="rounded bg-zinc-800 px-2 py-0.5 text-zinc-300 hover:bg-zinc-700"
            >
              PLANS
            </button>
            <button
              type="button"
              onClick={() => handleSendMessage("JOIN")}
              className="rounded bg-zinc-800 px-2 py-0.5 text-zinc-300 hover:bg-zinc-700"
            >
              JOIN
            </button>
            <button
              type="button"
              onClick={() => handleSendMessage("TRIAL")}
              className="rounded bg-zinc-800 px-2 py-0.5 text-zinc-300 hover:bg-zinc-700"
            >
              TRIAL
            </button>
            <button
              type="button"
              onClick={() => handleSendMessage("DELETE")}
              className="rounded bg-zinc-800 px-2 py-0.5 text-zinc-300 hover:bg-zinc-700"
            >
              DELETE (Privacy)
            </button>
          </div>

          {/* Chat Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendMessage();
            }}
            className="border-t border-zinc-800 bg-zinc-950 p-3 flex items-center gap-2"
          >
            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="Type your message as a customer..."
              disabled={isPending}
              className="flex-1 rounded-xl border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-xs sm:text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-hidden disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={isPending || !inputText.trim()}
              className="rounded-xl bg-emerald-500 px-4 py-2 text-xs sm:text-sm font-semibold text-black hover:bg-emerald-400 transition shadow-sm disabled:opacity-40"
            >
              {isPending ? "Sending..." : "Send"}
            </button>
          </form>
        </div>

        {/* Live Database Inspector Panel */}
        <div className="lg:col-span-5 flex flex-col h-[750px] rounded-2xl border border-zinc-800 bg-zinc-900/70 p-5 shadow-xl overflow-y-auto space-y-4">
          <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              Live Database Inspector
            </h2>
            <button
              type="button"
              onClick={() => loadState(selectedGymSlug, phoneInput)}
              className="text-xs text-emerald-400 hover:underline"
            >
              Refresh ↻
            </button>
          </div>

          {/* Customer & Lead Card */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3.5 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-zinc-200">Customer &amp; Lead</span>
              {dbState?.lead && (
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    dbState.lead.status === "NEW"
                      ? "bg-blue-500/20 text-blue-400"
                      : dbState.lead.status === "INTERESTED"
                      ? "bg-purple-500/20 text-purple-400"
                      : dbState.lead.status === "TRIAL_BOOKED"
                      ? "bg-amber-500/20 text-amber-400"
                      : dbState.lead.status === "CONVERTED"
                      ? "bg-emerald-500/20 text-emerald-400"
                      : "bg-zinc-700 text-zinc-300"
                  }`}
                >
                  {dbState.lead.status}
                </span>
              )}
            </div>

            {dbState?.customer ? (
              <div className="space-y-1 text-zinc-400">
                <p>
                  Name: <span className="text-zinc-200 font-medium">{dbState.customer.name || "—"}</span>
                </p>
                <p>
                  Phone: <span className="font-mono text-zinc-200">{dbState.customer.phoneE164}</span>
                </p>
                <p>
                  Age / Gender:{" "}
                  <span className="text-zinc-200">
                    {dbState.customer.age ?? "—"} / {dbState.customer.gender ?? "—"}
                  </span>
                </p>
                <p>
                  Priority:{" "}
                  <span className="font-semibold text-emerald-400">
                    {dbState.lead?.priorityOverride ?? dbState.lead?.calculatedPriority ?? "—"}
                  </span>
                </p>
              </div>
            ) : (
              <p className="text-zinc-500 italic">No customer created yet for this phone number.</p>
            )}
          </div>

          {/* Active Session Card */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3.5 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-zinc-200">Enquiry Session</span>
              {dbState?.session && (
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    dbState.session.status === "ACTIVE"
                      ? "bg-emerald-500/20 text-emerald-400"
                      : dbState.session.status === "COMPLETED"
                      ? "bg-blue-500/20 text-blue-400"
                      : "bg-zinc-700 text-zinc-400"
                  }`}
                >
                  {dbState.session.status}
                </span>
              )}
            </div>

            {dbState?.session ? (
              <div className="space-y-1 text-zinc-400">
                <p>
                  Session ID: <span className="font-mono text-[10px] text-zinc-300">{dbState.session.id}</span>
                </p>
                <p>
                  Questionnaire Version:{" "}
                  <span className="text-zinc-200 font-semibold">
                    v{dbState.session.versionNumber || "—"} (Immutable)
                  </span>
                </p>
                <p>
                  Current Question:{" "}
                  <span className="font-mono text-emerald-400">
                    {dbState.session.currentQuestionKey || "(Completed)"}
                  </span>
                </p>
              </div>
            ) : (
              <p className="text-zinc-500 italic">No session started yet.</p>
            )}
          </div>

          {/* Current Answers Ledger */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3.5 space-y-2 text-xs flex-1">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-zinc-200">
                Current Answers ({dbState?.answers.length || 0})
              </span>
            </div>

            {dbState?.answers && dbState.answers.length > 0 ? (
              <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                {dbState.answers.map((a) => (
                  <div
                    key={a.questionKey}
                    className="rounded-lg bg-zinc-900 p-2 border border-zinc-800/80 flex items-start justify-between gap-2"
                  >
                    <div>
                      <p className="font-mono font-semibold text-zinc-300">{a.questionKey}</p>
                      <p className="text-zinc-100 font-medium mt-0.5">
                        {Array.isArray(a.value) ? a.value.join(", ") : String(a.value)}
                      </p>
                    </div>
                    <span className="text-[10px] font-mono text-zinc-500">rev {a.revision}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-zinc-500 italic">No answers recorded yet.</p>
            )}
          </div>

          {/* Recommendation Snapshot Card */}
          {dbState?.recommendation && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-3.5 space-y-1 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-emerald-300">Recommended Plan Snapshot</span>
                <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-[10px] text-emerald-300 font-bold">
                  {dbState.recommendation.isExactMatch ? "Exact Match" : "Closest Fit"}
                </span>
              </div>
              <p className="text-sm font-bold text-zinc-100 mt-1">
                {dbState.recommendation.planName} (₹{dbState.recommendation.price})
              </p>
              <p className="text-zinc-300 mt-0.5">{dbState.recommendation.reason}</p>
            </div>
          )}

          {/* Trial Requests Card */}
          {dbState?.trialRequests && dbState.trialRequests.length > 0 && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-3.5 space-y-1.5 text-xs">
              <span className="font-semibold text-amber-300">Registered Trial Pass</span>
              {dbState.trialRequests.map((tr) => (
                <div key={tr.id} className="text-zinc-300 text-[11px]">
                  <p>
                    Slot:{" "}
                    <span className="font-medium text-white">
                      {new Date(tr.requestedFor).toLocaleString()}
                    </span>
                  </p>
                  <p>
                    Status: <span className="text-amber-400 font-bold">{tr.status}</span> ·{" "}
                    {tr.notes || "Pending staff confirmation"}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
