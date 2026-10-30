"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  CalendarCheck2,
  CreditCard,
  BotMessageSquare,
  Smartphone,
  LogOut,
  X,
  Dumbbell,
  Radio,
  ExternalLink,
} from "lucide-react";
import { useTransition } from "react";
import { logoutAction } from "@/app/login/actions";

interface SidebarProps {
  gym: {
    name: string;
    slug: string;
    status: string;
  };
  userEmail?: string;
  pendingTrialsCount?: number;
  activeLeadsCount?: number;
  isWhatsAppConnected?: boolean;
  isOpen: boolean;
  onClose: () => void;
}

interface NavItem {
  name: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string | number;
  badgeColor?: string;
  exact?: boolean;
}

export function Sidebar({
  gym,
  userEmail,
  pendingTrialsCount = 0,
  activeLeadsCount = 0,
  isWhatsAppConnected = false,
  isOpen,
  onClose,
}: SidebarProps) {
  const pathname = usePathname();
  const [isLoggingOut, startLogout] = useTransition();

  const mainNavItems: NavItem[] = [
    {
      name: "Overview",
      href: "/",
      icon: LayoutDashboard,
      exact: true,
    },
    {
      name: "Leads",
      href: "/leads",
      icon: Users,
      badge: activeLeadsCount > 0 ? activeLeadsCount : undefined,
      badgeColor: "bg-blue-100 text-blue-700 font-semibold",
    },
    {
      name: "Trial Requests",
      href: "/trials",
      icon: CalendarCheck2,
      badge: pendingTrialsCount > 0 ? pendingTrialsCount : undefined,
      badgeColor: "bg-amber-100 text-amber-800 font-bold animate-pulse",
    },
    {
      name: "Membership Plans",
      href: "/plans",
      icon: CreditCard,
    },
  ];

  const automationNavItems: NavItem[] = [
    {
      name: "Chatbot Setup",
      href: "/chatbot-setup",
      icon: BotMessageSquare,
    },
    {
      name: "Chatbot Simulator",
      href: "/simulator",
      icon: Smartphone,
      badge: "Test",
      badgeColor: "bg-emerald-100 text-emerald-800 font-semibold",
    },
  ];

  const isActive = (item: NavItem) => {
    if (item.exact) {
      return pathname === item.href;
    }
    return pathname.startsWith(item.href);
  };

  const userInitial = userEmail ? userEmail.charAt(0).toUpperCase() : "G";

  return (
    <>
      {/* Mobile Backdrop Overlay */}
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-zinc-950/60 backdrop-blur-xs transition-opacity lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      {/* Sidebar Panel: Sticky on desktop so it never disappears on long pages, slide-over on mobile */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex h-dvh w-72 flex-col border-r border-zinc-200/90 bg-white transition-transform duration-300 ease-in-out lg:sticky lg:top-0 lg:h-screen lg:w-64 xl:w-72 lg:translate-x-0 ${
          isOpen ? "translate-x-0 shadow-2xl" : "-translate-x-full"
        }`}
      >
        {/* Gym Brand Header */}
        <div className="flex h-20 shrink-0 items-center justify-between border-b border-zinc-100 px-6">
          <Link
            href="/"
            className="flex items-center gap-3.5 focus:outline-none"
            onClick={onClose}
          >
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-zinc-950 text-white shadow-sm ring-1 ring-zinc-950/10 transition group-hover:scale-105">
              <Dumbbell className="h-5 w-5 text-emerald-400" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="text-base font-bold tracking-tight text-zinc-950 truncate">
                  GymFlow
                </span>
                <span className="rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 ring-1 ring-emerald-600/20">
                  SaaS
                </span>
              </div>
              <p className="truncate text-xs text-zinc-500 font-medium">
                {gym.name}
              </p>
            </div>
          </Link>

          {/* Mobile Close Button */}
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600 lg:hidden"
            aria-label="Close sidebar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Gym Workspace Pill */}
        <div className="shrink-0 px-4 pt-4 pb-2">
          <div className="rounded-xl border border-zinc-200/70 bg-zinc-50/70 p-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Workspace
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100/80 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Live
              </span>
            </div>
            <p className="mt-1 text-xs font-semibold text-zinc-900 truncate">
              {gym.name}
            </p>
            <p className="text-[11px] text-zinc-500 font-mono truncate">
              /{gym.slug}
            </p>
          </div>
        </div>

        {/* Navigation Sections */}
        <nav className="flex-1 space-y-6 overflow-y-auto px-4 py-3">
          {/* Main Section */}
          <div>
            <div className="px-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-2">
              Management
            </div>
            <div className="space-y-1">
              {mainNavItems.map((item) => {
                const active = isActive(item);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={onClose}
                    className={`group flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition-all ${
                      active
                        ? "bg-zinc-950 text-white shadow-xs"
                        : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Icon
                        className={`h-4.5 w-4.5 shrink-0 transition-colors ${
                          active
                            ? "text-emerald-400"
                            : "text-zinc-400 group-hover:text-zinc-900"
                        }`}
                      />
                      <span className="truncate">{item.name}</span>
                    </div>

                    {item.badge !== undefined && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-semibold shrink-0 ${
                          active
                            ? "bg-zinc-800 text-zinc-100"
                            : item.badgeColor ?? "bg-zinc-100 text-zinc-600"
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          </div>

          {/* AI & Automation Section */}
          <div>
            <div className="px-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-2">
              AI Receptionist
            </div>
            <div className="space-y-1">
              {automationNavItems.map((item) => {
                const active = isActive(item);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={onClose}
                    className={`group flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition-all ${
                      active
                        ? "bg-zinc-950 text-white shadow-xs"
                        : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Icon
                        className={`h-4.5 w-4.5 shrink-0 transition-colors ${
                          active
                            ? "text-emerald-400"
                            : "text-zinc-400 group-hover:text-zinc-900"
                        }`}
                      />
                      <span className="truncate">{item.name}</span>
                    </div>

                    {item.badge !== undefined && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold shrink-0 ${
                          active
                            ? "bg-zinc-800 text-zinc-100"
                            : item.badgeColor ?? "bg-zinc-100 text-zinc-600"
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          </div>

          {/* WhatsApp Status Widget: Reflects accurate connected vs disconnected state */}
          <div className="rounded-xl border border-zinc-200/80 bg-linear-to-b from-zinc-50 to-white p-3.5 shadow-2xs">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-800">
                <Radio
                  className={`h-3.5 w-3.5 ${
                    isWhatsAppConnected
                      ? "text-emerald-500 animate-pulse"
                      : "text-amber-500"
                  }`}
                />
                WhatsApp Cloud API
              </div>
              <span
                className={`text-[10px] font-bold uppercase tracking-wider rounded px-1.5 py-0.5 ${
                  isWhatsAppConnected
                    ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20"
                    : "bg-amber-50 text-amber-700 ring-1 ring-amber-600/20"
                }`}
              >
                {isWhatsAppConnected ? "Connected" : "Not Linked"}
              </span>
            </div>
            <p className="mt-1.5 text-[11px] text-zinc-500 leading-relaxed">
              {isWhatsAppConnected
                ? "Inbound webhooks and outbound messaging operational."
                : "No active phone number linked. Inbound messages will be ignored until connected."}
            </p>
            <Link
              href="/simulator"
              onClick={onClose}
              className={`mt-2.5 inline-flex items-center gap-1 text-[11px] font-semibold ${
                isWhatsAppConnected
                  ? "text-emerald-700 hover:text-emerald-800"
                  : "text-amber-800 hover:text-amber-900"
              }`}
            >
              Test with Simulator <ExternalLink className="h-3 w-3" />
            </Link>
          </div>
        </nav>

        {/* Footer User Profile & Logout */}
        <div className="shrink-0 border-t border-zinc-200/80 bg-zinc-50/50 p-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-xs font-bold text-white shadow-xs">
                {userInitial}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-zinc-900">
                  {userEmail ?? "Gym Administrator"}
                </p>
                <p className="text-[11px] text-zinc-500 font-medium truncate">
                  Dashboard Owner
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                startLogout(async () => {
                  await logoutAction();
                });
              }}
              disabled={isLoggingOut}
              className="rounded-xl p-2 text-zinc-400 hover:bg-zinc-200/80 hover:text-zinc-800 transition disabled:opacity-50"
              title="Sign Out"
              aria-label="Sign Out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
