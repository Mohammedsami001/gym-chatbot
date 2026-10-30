"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, Smartphone, Sparkles, ChevronRight, Dumbbell } from "lucide-react";
import { SignOutButton } from "@/components/SignOutButton";

interface DashboardHeaderProps {
  gymName: string;
  gymSlug: string;
  userEmail?: string;
  isWhatsAppConnected?: boolean;
  onOpenMobileMenu: () => void;
}

const pageTitles: Record<string, { title: string; category: string }> = {
  "/": { title: "Dashboard Overview", category: "Management" },
  "/leads": { title: "Leads Management", category: "Management" },
  "/trials": { title: "Trial Requests", category: "Management" },
  "/plans": { title: "Membership Plans", category: "Management" },
  "/chatbot-setup": { title: "Chatbot Setup", category: "AI Receptionist" },
  "/simulator": { title: "WhatsApp Simulator", category: "Testing Tools" },
};

export function DashboardHeader({
  gymName,
  userEmail,
  isWhatsAppConnected = false,
  onOpenMobileMenu,
}: DashboardHeaderProps) {
  const pathname = usePathname();

  // Determine current page info
  let currentInfo = pageTitles[pathname];
  if (!currentInfo) {
    if (pathname.startsWith("/leads/")) {
      currentInfo = { title: "Lead Profile", category: "Leads" };
    } else {
      currentInfo = { title: "Dashboard", category: "GymFlow" };
    }
  }

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between border-b border-zinc-200/80 bg-white/80 px-4 backdrop-blur-md sm:px-6 lg:px-8">
      {/* Left: Mobile Toggle & Breadcrumbs */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="rounded-xl border border-zinc-200 p-2 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 lg:hidden"
          aria-label="Open navigation sidebar"
        >
          <Menu className="h-5 w-5" />
        </button>

        {/* Small screen mobile logo */}
        <div className="flex items-center gap-2 lg:hidden">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-950 text-white">
            <Dumbbell className="h-4 w-4 text-emerald-400" />
          </div>
        </div>

        {/* Breadcrumb info */}
        <div className="hidden sm:flex items-center gap-2 text-xs font-medium text-zinc-400">
          <span className="font-semibold text-zinc-800">{gymName}</span>
          <ChevronRight className="h-3.5 w-3.5" />
          <span className="text-zinc-500">{currentInfo.category}</span>
          <ChevronRight className="h-3.5 w-3.5" />
          <span className="font-semibold text-zinc-900">{currentInfo.title}</span>
        </div>

        {/* Simple title for small mobile */}
        <span className="sm:hidden text-sm font-semibold text-zinc-900">
          {currentInfo.title}
        </span>
      </div>

      {/* Right: Quick Actions & Status */}
      <div className="flex items-center gap-2.5 sm:gap-3">
        {/* Simulator Quick Action */}
        <Link
          href="/simulator"
          className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50/70 px-3 py-1.5 text-xs font-semibold text-emerald-800 shadow-2xs transition hover:bg-emerald-100 hover:border-emerald-400"
          title="Open WhatsApp Chatbot Simulator"
        >
          <Smartphone className="h-3.5 w-3.5 text-emerald-600" />
          <span className="hidden md:inline">Open Simulator</span>
          <span className="md:hidden">Simulator</span>
          <Sparkles className="h-3 w-3 text-emerald-500" />
        </Link>

        {/* Status Indicator */}
        <div className="hidden lg:flex items-center gap-2 rounded-xl border border-zinc-200/80 bg-zinc-50 px-3 py-1.5 text-xs font-medium text-zinc-600">
          <span
            className={`h-2 w-2 rounded-full ${
              isWhatsAppConnected
                ? "bg-emerald-500 animate-pulse"
                : "bg-amber-500"
            }`}
          />
          <span className="text-zinc-700 font-semibold">
            {isWhatsAppConnected ? "WhatsApp: Connected" : "WhatsApp: Setup Pending"}
          </span>
        </div>

        {/* User Email chip */}
        {userEmail && (
          <span className="hidden xl:inline-block text-xs text-zinc-400 font-mono max-w-[180px] truncate">
            {userEmail}
          </span>
        )}

        <div className="h-4 w-px bg-zinc-200 hidden sm:block" />

        {/* Sign Out Button */}
        <SignOutButton className="rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 shadow-2xs transition hover:bg-zinc-100 hover:text-zinc-950" />
      </div>
    </header>
  );
}
