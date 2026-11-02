"use client";

import * as React from "react";
import {
  Avatar,
  AvatarFallback,
} from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { ChevronsUpDown, LogOut, ShieldCheck } from "lucide-react";
import { logoutAction } from "@/app/login/actions";

export function NavUser({
  user,
}: {
  user: {
    name: string;
    email: string;
    role?: string;
    avatar?: string;
  };
}) {
  const { isMobile } = useSidebar();
  const [isLoggingOut, startLogout] = React.useTransition();

  const initials = user.name
    ? user.name
        .split(" ")
        .map((n) => n[0])
        .slice(0, 2)
        .join("")
        .toUpperCase()
    : "GF";

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              size="lg"
              className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground hover:bg-zinc-100"
            >
              <Avatar className="h-8 w-8 rounded-lg border border-zinc-200">
                <AvatarFallback className="rounded-lg bg-zinc-950 font-bold text-white text-xs">
                  {initials}
                </AvatarFallback>
              </Avatar>
              <div className="grid flex-1 text-left text-xs leading-tight">
                <span className="truncate font-semibold text-zinc-950">{user.name}</span>
                <span className="truncate text-[11px] text-zinc-500">{user.email}</span>
              </div>
              <ChevronsUpDown className="ml-auto size-3.5 text-zinc-400" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="w-56 rounded-lg border-zinc-200 bg-white"
            side={isMobile ? "bottom" : "right"}
            align="end"
            sideOffset={4}
          >
            <DropdownMenuLabel className="p-0 font-normal">
              <div className="flex items-center gap-2 px-2 py-2 text-left text-xs">
                <Avatar className="h-8 w-8 rounded-lg">
                  <AvatarFallback className="rounded-lg bg-zinc-950 text-white font-bold text-xs">
                    {initials}
                  </AvatarFallback>
                </Avatar>
                <div className="grid flex-1 text-left text-xs leading-tight">
                  <span className="truncate font-semibold text-zinc-950">{user.name}</span>
                  <span className="truncate text-[11px] text-zinc-500">{user.email}</span>
                </div>
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <div className="px-2 py-1 text-[11px] text-zinc-400 flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-zinc-500" />
              <span>Role: {user.role || "Gym Owner"}</span>
            </div>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => {
                startLogout(async () => {
                  await logoutAction();
                });
              }}
              disabled={isLoggingOut}
              className="cursor-pointer text-xs text-zinc-700 hover:text-zinc-950 focus:text-zinc-950"
            >
              <LogOut className="h-3.5 w-3.5 mr-1.5" />
              <span>{isLoggingOut ? "Signing out..." : "Sign Out"}</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
