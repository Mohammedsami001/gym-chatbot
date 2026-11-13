"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, Users, Settings, Smartphone, Dumbbell } from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar";
import { NavUser } from "@/components/nav-user";

export interface AppSidebarProps extends React.ComponentProps<typeof Sidebar> {
  gym: {
    id: string;
    name: string;
    slug: string;
    status: string;
  };
  userEmail?: string;
  pendingTrialsCount?: number;
  activeLeadsCount?: number;
  isWhatsAppConnected?: boolean;
}

export function AppSidebar({
  gym,
  userEmail,
  pendingTrialsCount: _pendingTrialsCount = 0,
  activeLeadsCount: _activeLeadsCount = 0,
  isWhatsAppConnected: _unused,
  ...props
}: AppSidebarProps) {
  void _pendingTrialsCount;
  void _activeLeadsCount;
  void _unused;
  const pathname = usePathname();

  const navItems = [
    {
      title: "Dashboard",
      url: "/",
      icon: LayoutDashboard,
      isActive: pathname === "/",
    },
    {
      title: "Clients",
      url: "/clients",
      icon: Users,
      isActive: pathname.startsWith("/clients") || pathname.startsWith("/leads"),
    },
    {
      title: "Settings",
      url: "/settings",
      icon: Settings,
      isActive:
        pathname.startsWith("/settings") ||
        pathname.startsWith("/plans") ||
        pathname.startsWith("/chatbot-setup"),
    },
    {
      title: "WhatsApp Preview",
      url: "/preview",
      icon: Smartphone,
      isActive: pathname.startsWith("/preview") || pathname.startsWith("/simulator"),
    },
  ];

  return (
    <Sidebar collapsible="icon" className="border-r border-sidebar-border bg-white" {...props}>
      <SidebarHeader className="border-b border-sidebar-border px-3 py-3">
        <Link href="/" className="flex items-center gap-2.5 px-1 focus:outline-none group">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-zinc-950 text-white transition group-hover:bg-zinc-800">
            <Dumbbell className="h-5 w-5 text-white" />
          </div>
          <div className="grid flex-1 text-left leading-tight group-data-[collapsible=icon]:hidden">
            <span className="truncate font-bold tracking-tight text-zinc-950 text-base">
              GymFlow
            </span>
            <span className="truncate text-xs text-zinc-500 font-medium">{gym.name}</span>
          </div>
        </Link>
      </SidebarHeader>

      <SidebarContent className="px-2 py-3">
        <SidebarMenu className="gap-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <SidebarMenuItem key={item.title}>
                <SidebarMenuButton
                  asChild
                  isActive={item.isActive}
                  tooltip={item.title}
                  className={`h-9 px-3 text-sm font-medium transition-colors hover:bg-zinc-100 hover:text-zinc-950 dark:hover:bg-zinc-800 dark:hover:text-zinc-50 ${
                    item.isActive
                      ? "text-zinc-950 font-semibold bg-zinc-100 dark:bg-zinc-800 dark:text-zinc-100"
                      : "text-zinc-600 dark:text-zinc-400"
                  }`}
                >
                  <Link href={item.url} prefetch={true} className="flex items-center gap-2.5">
                    <Icon className="h-4.5 w-4.5 shrink-0" />
                    <span>{item.title}</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            );
          })}
        </SidebarMenu>
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border p-2">
        <NavUser
          user={{
            name: gym.name,
            email: userEmail || "owner@gymflow.com",
            role: "Gym Owner",
          }}
        />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
