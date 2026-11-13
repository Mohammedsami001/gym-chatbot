"use client";

import * as React from "react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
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
              className="h-12 data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground hover:bg-zinc-100"
            >
              <Avatar className="h-9 w-9 rounded-lg border border-zinc-200">
                <AvatarFallback className="rounded-lg bg-zinc-950 font-bold text-white text-xs">
                  {initials}
                </AvatarFallback>
              </Avatar>
              <div className="grid flex-1 text-left leading-tight">
                <span className="truncate font-semibold text-zinc-950 text-sm">{user.name}</span>
                <span className="truncate text-xs text-zinc-500 font-normal">{user.email}</span>
              </div>
              <ChevronsUpDown className="ml-auto size-4 text-zinc-400" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="w-60 rounded-lg border-zinc-200 bg-white p-1"
            side={isMobile ? "bottom" : "right"}
            align="end"
            sideOffset={4}
          >
            <DropdownMenuLabel className="p-0 font-normal">
              <div className="flex items-center gap-2.5 px-2.5 py-2 text-left">
                <Avatar className="h-9 w-9 rounded-lg">
                  <AvatarFallback className="rounded-lg bg-zinc-950 text-white font-bold text-xs">
                    {initials}
                  </AvatarFallback>
                </Avatar>
                <div className="grid flex-1 text-left leading-tight">
                  <span className="truncate font-semibold text-zinc-950 text-sm">{user.name}</span>
                  <span className="truncate text-xs text-zinc-500">{user.email}</span>
                </div>
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <div className="px-2.5 py-1.5 text-xs text-zinc-600 flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-zinc-500" />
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
              className="cursor-pointer text-sm text-zinc-700 hover:text-zinc-950 focus:text-zinc-950 py-2"
            >
              <LogOut className="h-4 w-4 mr-2" />
              <span>{isLoggingOut ? "Signing out..." : "Sign Out"}</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
