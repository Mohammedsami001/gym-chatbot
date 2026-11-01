"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { AppSidebar } from "@/components/app-sidebar";
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";

interface DashboardShellProps {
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
  children: React.ReactNode;
}

export function DashboardShell({
  gym,
  userEmail,
  pendingTrialsCount = 0,
  activeLeadsCount = 0,
  isWhatsAppConnected = false,
  children,
}: DashboardShellProps) {
  const pathname = usePathname();

  // Resolve breadcrumbs dynamically
  let sectionTitle = "Dashboard";
  let subSection: string | null = null;

  if (pathname.startsWith("/clients") || pathname.startsWith("/leads")) {
    sectionTitle = "Clients";
    if (pathname.includes("/leads/") && pathname !== "/leads") {
      subSection = "Enquiry Detail";
    }
  } else if (
    pathname.startsWith("/settings") ||
    pathname.startsWith("/plans") ||
    pathname.startsWith("/chatbot-setup")
  ) {
    sectionTitle = "Settings";
    if (pathname.startsWith("/plans")) subSection = "Membership Plans";
    if (pathname.startsWith("/chatbot-setup")) subSection = "Chatbot Questionnaire";
  } else if (pathname.startsWith("/preview") || pathname.startsWith("/simulator")) {
    sectionTitle = "WhatsApp Preview";
  } else if (pathname.startsWith("/trials")) {
    sectionTitle = "Clients";
    subSection = "Trial Requests";
  }

  return (
    <SidebarProvider>
      <AppSidebar
        gym={gym}
        userEmail={userEmail}
        pendingTrialsCount={pendingTrialsCount}
        activeLeadsCount={activeLeadsCount}
        isWhatsAppConnected={isWhatsAppConnected}
      />
      <SidebarInset className="bg-zinc-50/40 text-zinc-950 min-w-0">
        <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-zinc-200 bg-white px-4 transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-12 sticky top-0 z-10">
          <div className="flex items-center gap-2">
            <SidebarTrigger className="-ml-1 text-zinc-600 hover:text-zinc-950" />
            <Separator orientation="vertical" className="mr-2 h-4 bg-zinc-200" />
            <Breadcrumb>
              <BreadcrumbList>
                <BreadcrumbItem>
                  <BreadcrumbLink href="/" className="text-zinc-500 hover:text-zinc-950 text-xs">
                    GymFlow
                  </BreadcrumbLink>
                </BreadcrumbItem>
                <BreadcrumbSeparator />
                <BreadcrumbItem>
                  {subSection ? (
                    <BreadcrumbLink
                      href={
                        sectionTitle === "Clients"
                          ? "/clients"
                          : sectionTitle === "Settings"
                          ? "/settings"
                          : "/"
                      }
                      className="text-zinc-500 hover:text-zinc-950 text-xs"
                    >
                      {sectionTitle}
                    </BreadcrumbLink>
                  ) : (
                    <BreadcrumbPage className="font-semibold text-zinc-950 text-xs">
                      {sectionTitle}
                    </BreadcrumbPage>
                  )}
                </BreadcrumbItem>
                {subSection && (
                  <>
                    <BreadcrumbSeparator />
                    <BreadcrumbItem>
                      <BreadcrumbPage className="font-semibold text-zinc-950 text-xs">
                        {subSection}
                      </BreadcrumbPage>
                    </BreadcrumbItem>
                  </>
                )}
              </BreadcrumbList>
            </Breadcrumb>
          </div>

          <div className="flex items-center gap-2">
            <Badge variant="outline" className="text-[10px] font-mono border-zinc-200 text-zinc-600 hidden sm:inline-flex">
              {gym.name}
            </Badge>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-7xl">{children}</div>
        </main>
      </SidebarInset>
    </SidebarProvider>
  );
}
