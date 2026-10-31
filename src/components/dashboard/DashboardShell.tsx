"use client";

import { useState } from "react";
import { Sidebar } from "./Sidebar";
import { DashboardHeader } from "./DashboardHeader";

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
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <div className="flex min-h-screen bg-zinc-50/50 text-zinc-950 antialiased font-sans selection:bg-zinc-950 selection:text-white">
      {/* Sidebar (Desktop sticky, Mobile slide-over drawer) */}
      <Sidebar
        gym={gym}
        userEmail={userEmail}
        pendingTrialsCount={pendingTrialsCount}
        activeLeadsCount={activeLeadsCount}
        isWhatsAppConnected={isWhatsAppConnected}
        isOpen={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
      />

      {/* Main Content Area */}
      <div className="flex flex-1 flex-col min-w-0">
        <DashboardHeader
          gymName={gym.name}
          gymSlug={gym.slug}
          userEmail={userEmail}
          isWhatsAppConnected={isWhatsAppConnected}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
        />

        <main className="flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
          <div className="mx-auto max-w-6xl">{children}</div>
        </main>
      </div>
    </div>
  );
}
