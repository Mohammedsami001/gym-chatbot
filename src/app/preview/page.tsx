import { connection } from "next/server";
import { Suspense } from "react";
import { requirePageAuth } from "@/runtime/auth";
import { DashboardShell } from "@/components/dashboard";
import { WhatsAppPreviewClient } from "./WhatsAppPreviewClient";
import { Skeleton } from "@/components/ui/skeleton";

async function PreviewContent() {
  await connection();
  const { gym, account } = await requirePageAuth("/preview");

  return (
    <DashboardShell
      gym={gym}
      userEmail={account?.email}
    >
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-zinc-950 sm:text-2xl">
            WhatsApp Chatbot Preview
          </h1>
          <p className="mt-1 text-xs text-zinc-500 max-w-2xl">
            Interactive virtual phone simulation. Test welcome greetings, qualification questions,
            lead scoring, and appointment bookings without transmitting external WhatsApp messages.
          </p>
        </div>

        <WhatsAppPreviewClient gym={gym} />
      </div>
    </DashboardShell>
  );
}

function PreviewLoading() {
  return (
    <div className="space-y-6 p-4">
      <div className="space-y-2">
        <Skeleton className="h-7 w-48 bg-zinc-200" />
        <Skeleton className="h-4 w-96 bg-zinc-100" />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-5 flex justify-center">
          <Skeleton className="h-[650px] w-[340px] rounded-[48px] bg-zinc-200" />
        </div>
        <div className="lg:col-span-7 space-y-4">
          <Skeleton className="h-28 w-full bg-zinc-100 rounded-lg" />
          <Skeleton className="h-32 w-full bg-zinc-100 rounded-lg" />
          <Skeleton className="h-64 w-full bg-zinc-100 rounded-lg" />
        </div>
      </div>
    </div>
  );
}

export default function PreviewPage() {
  return (
    <Suspense fallback={<PreviewLoading />}>
      <PreviewContent />
    </Suspense>
  );
}

