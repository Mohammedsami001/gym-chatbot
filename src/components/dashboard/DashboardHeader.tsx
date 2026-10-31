"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, Smartphone, ChevronRight, Dumbbell } from "lucide-react";
import { SignOutButton } from "@/components/SignOutButton";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

interface DashboardHeaderProps {
  gymName: string;
  gymSlug: string;
  userEmail?: string;
  isWhatsAppConnected?: boolean;
  onOpenMobileMenu: () => void;
}

const pageTitles: Record<string, { title: string; category: string }> = {
  "/": { title: "Overview", category: "Management" },
  "/leads": { title: "Leads", category: "Management" },
  "/trials": { title: "Trial Requests", category: "Management" },
  "/plans": { title: "Membership Plans", category: "Management" },
  "/chatbot-setup": { title: "Chatbot Setup", category: "AI Receptionist" },
  "/simulator": { title: "Simulator", category: "AI Receptionist" },
};

export function DashboardHeader({
  gymName,
  userEmail,
  isWhatsAppConnected = false,
  onOpenMobileMenu,
}: DashboardHeaderProps) {
  const pathname = usePathname();

  let currentInfo = pageTitles[pathname];
  if (!currentInfo) {
    if (pathname.startsWith("/leads/")) {
      currentInfo = { title: "Lead Profile", category: "Leads" };
    } else {
      currentInfo = { title: "Dashboard", category: "GymFlow" };
    }
  }

  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between border-b border-zinc-200 bg-white/95 px-4 backdrop-blur-md sm:px-6">
      {/* Left: Mobile Toggle & Minimal Breadcrumbs */}
      <div className="flex items-center gap-3">
        <Button
          type="button"
          variant="outline"
          size="icon-xs"
          onClick={onOpenMobileMenu}
          className="lg:hidden"
          aria-label="Open navigation sidebar"
        >
          <Menu className="h-4 w-4" />
        </Button>

        {/* Small screen mobile logo */}
        <div className="flex items-center gap-2 lg:hidden">
          <div className="flex h-7 w-7 items-center justify-center rounded-md bg-zinc-950 text-white">
            <Dumbbell className="h-3.5 w-3.5" />
          </div>
        </div>

        {/* Breadcrumb info */}
        <div className="hidden sm:flex items-center gap-1.5 text-xs text-zinc-500">
          <span className="font-medium text-zinc-900">{gymName}</span>
          <ChevronRight className="h-3 w-3 text-zinc-300" />
          <span className="text-zinc-500">{currentInfo.category}</span>
          <ChevronRight className="h-3 w-3 text-zinc-300" />
          <span className="font-semibold text-zinc-950">{currentInfo.title}</span>
        </div>

        {/* Mobile simple title */}
        <span className="sm:hidden text-xs font-semibold text-zinc-900">
          {currentInfo.title}
        </span>
      </div>

      {/* Right: Quick Actions & Status */}
      <div className="flex items-center gap-2 sm:gap-2.5">
        {/* Simulator Link */}
        <Button asChild variant="outline" size="sm" className="h-7 text-xs font-medium border-zinc-200">
          <Link href="/simulator">
            <Smartphone className="h-3.5 w-3.5 text-zinc-500 mr-1" />
            <span className="hidden md:inline">Simulator</span>
          </Link>
        </Button>

        {/* WhatsApp Status Indicator */}
        <Badge
          variant="outline"
          className="hidden md:inline-flex items-center gap-1.5 h-7 px-2.5 text-xs font-normal border-zinc-200 bg-zinc-50/50 text-zinc-700"
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              isWhatsAppConnected
                ? "bg-zinc-950 ring-2 ring-zinc-300"
                : "bg-transparent border border-zinc-400"
            }`}
          />
          <span>{isWhatsAppConnected ? "WhatsApp Online" : "Setup Pending"}</span>
        </Badge>

        {/* User Email */}
        {userEmail && (
          <span className="hidden xl:inline-block text-[11px] text-zinc-400 font-mono max-w-[160px] truncate">
            {userEmail}
          </span>
        )}

        <div className="h-4 w-px bg-zinc-200 hidden sm:block" />

        {/* Sign Out */}
        <SignOutButton
          variant="ghost"
          size="sm"
          className="h-7 text-xs font-normal text-zinc-500 hover:text-zinc-950 hover:bg-zinc-100"
        />
      </div>
    </header>
  );
}
