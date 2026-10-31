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
  ArrowUpRight,
} from "lucide-react";
import { useTransition } from "react";
import { logoutAction } from "@/app/login/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Separator } from "@/components/ui/separator";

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
    },
    {
      name: "Trial Requests",
      href: "/trials",
      icon: CalendarCheck2,
      badge: pendingTrialsCount > 0 ? pendingTrialsCount : undefined,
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
      name: "WhatsApp Simulator",
      href: "/simulator",
      icon: Smartphone,
      badge: "Sim",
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
          className="fixed inset-0 z-40 bg-zinc-950/40 backdrop-blur-xs transition-opacity lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      {/* Sidebar Panel: Minimalist monochrome */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex h-dvh w-72 flex-col border-r border-zinc-200 bg-white transition-transform duration-200 ease-in-out lg:sticky lg:top-0 lg:h-screen lg:w-64 xl:w-72 lg:translate-x-0 ${
          isOpen ? "translate-x-0 shadow-xl" : "-translate-x-full"
        }`}
      >
        {/* Brand Header */}
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-zinc-100 px-5">
          <Link
            href="/"
            className="flex items-center gap-3 focus:outline-none group"
            onClick={onClose}
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-zinc-950 text-white transition group-hover:bg-zinc-800">
              <Dumbbell className="h-4 w-4 text-white" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-semibold tracking-tight text-zinc-950">
                  GymFlow
                </span>
                <Badge variant="outline" className="px-1.5 py-0 text-[10px] font-mono text-zinc-500 border-zinc-200">
                  AI
                </Badge>
              </div>
              <p className="truncate text-xs text-zinc-400 font-medium">
                {gym.name}
              </p>
            </div>
          </Link>

          {/* Mobile Close Button */}
          <Button
            variant="ghost"
            size="icon-xs"
            onClick={onClose}
            className="text-zinc-500 hover:text-zinc-950 lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        {/* Workspace Pill */}
        <div className="shrink-0 px-4 pt-4 pb-2">
          <div className="rounded-lg border border-zinc-200/80 bg-zinc-50/70 p-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                Workspace
              </span>
              <span className="flex items-center gap-1 text-[10px] font-medium text-zinc-600">
                <span className="h-1.5 w-1.5 rounded-full bg-zinc-950" />
                Active
              </span>
            </div>
            <p className="mt-1 text-xs font-semibold text-zinc-900 truncate">
              {gym.name}
            </p>
            <p className="text-[11px] text-zinc-400 font-mono truncate">
              /{gym.slug}
            </p>
          </div>
        </div>

        {/* Navigation Sections */}
        <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-3">
          {/* Main Section */}
          <div>
            <div className="px-3 text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1.5">
              Management
            </div>
            <div className="space-y-0.5">
              {mainNavItems.map((item) => {
                const active = isActive(item);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={onClose}
                    className={`group flex items-center justify-between rounded-md px-3 py-2 text-xs font-medium transition-colors ${
                      active
                        ? "bg-zinc-950 text-white"
                        : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={`h-4 w-4 shrink-0 transition-colors ${
                          active ? "text-white" : "text-zinc-400 group-hover:text-zinc-950"
                        }`}
                      />
                      <span className="truncate">{item.name}</span>
                    </div>

                    {item.badge !== undefined && (
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-mono font-medium shrink-0 ${
                          active
                            ? "bg-zinc-800 text-zinc-100"
                            : "bg-zinc-100 text-zinc-700 border border-zinc-200"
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

          <Separator className="bg-zinc-100" />

          {/* AI & Automation Section */}
          <div>
            <div className="px-3 text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1.5">
              AI Receptionist
            </div>
            <div className="space-y-0.5">
              {automationNavItems.map((item) => {
                const active = isActive(item);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={onClose}
                    className={`group flex items-center justify-between rounded-md px-3 py-2 text-xs font-medium transition-colors ${
                      active
                        ? "bg-zinc-950 text-white"
                        : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={`h-4 w-4 shrink-0 transition-colors ${
                          active ? "text-white" : "text-zinc-400 group-hover:text-zinc-950"
                        }`}
                      />
                      <span className="truncate">{item.name}</span>
                    </div>

                    {item.badge !== undefined && (
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-mono font-medium shrink-0 ${
                          active
                            ? "bg-zinc-800 text-zinc-100"
                            : "bg-zinc-100 text-zinc-700 border border-zinc-200"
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

          {/* WhatsApp Status Widget: Minimal monochrome */}
          <div className="rounded-lg border border-zinc-200/90 bg-zinc-50/40 p-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-medium text-zinc-900">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    isWhatsAppConnected
                      ? "bg-zinc-950 ring-2 ring-zinc-300"
                      : "bg-transparent border border-zinc-400"
                  }`}
                />
                WhatsApp API
              </div>
              <Badge
                variant="outline"
                className="text-[10px] font-mono px-1.5 py-0 border-zinc-200 text-zinc-600"
              >
                {isWhatsAppConnected ? "Connected" : "Not Linked"}
              </Badge>
            </div>
            <p className="mt-1.5 text-[11px] text-zinc-500 leading-normal">
              {isWhatsAppConnected
                ? "Inbound webhooks and outbound messaging operational."
                : "No phone linked. Inbound messages are dropped."}
            </p>
            <Button
              asChild
              variant="outline"
              size="xs"
              className="mt-2.5 w-full text-xs font-normal justify-between border-zinc-200 bg-white hover:bg-zinc-50"
            >
              <Link href="/simulator" onClick={onClose}>
                <span>Open Simulator</span>
                <ArrowUpRight className="h-3 w-3 text-zinc-400" />
              </Link>
            </Button>
          </div>
        </nav>

        {/* Footer User Profile & Logout */}
        <div className="shrink-0 border-t border-zinc-100 bg-zinc-50/50 p-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Avatar className="h-8 w-8 rounded-lg border border-zinc-200 bg-zinc-950 text-white">
                <AvatarFallback className="bg-zinc-950 text-white text-xs font-medium">
                  {userInitial}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium text-zinc-950">
                  {userEmail ?? "Admin"}
                </p>
                <p className="text-[10px] text-zinc-400 font-mono truncate">
                  Owner
                </p>
              </div>
            </div>

            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={() => {
                startLogout(async () => {
                  await logoutAction();
                });
              }}
              disabled={isLoggingOut}
              className="text-zinc-400 hover:text-zinc-950"
              title="Sign Out"
            >
              <LogOut className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </aside>
    </>
  );
}
