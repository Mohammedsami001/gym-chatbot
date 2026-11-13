import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { getCurrentGym } from "@/runtime/auth";
import { RegisterForm } from "./RegisterForm";
import { Dumbbell } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

async function RegisterContent() {
  await connection();
  const auth = await getCurrentGym();
  if (auth && auth.gym) {
    redirect("/");
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-zinc-50/50 px-4 py-12 antialiased selection:bg-zinc-950 selection:text-white">
      <div className="w-full max-w-md">
        <Card className="border-zinc-200 bg-white shadow-none">
          <CardHeader className="text-center pb-4">
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-lg bg-zinc-950 text-white">
              <Dumbbell className="h-5 w-5" />
            </div>
            <CardTitle className="mt-3 text-lg font-bold tracking-tight text-zinc-950">
              Get Started with GymFlow
            </CardTitle>
            <CardDescription className="text-xs text-zinc-500">
              Set up your gym&apos;s multi-tenant WhatsApp lead capture and CRM workspace in seconds.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <RegisterForm />
            <p className="mt-6 text-center text-[11px] text-zinc-400">
              GymFlow Multi-Tenant Cloud Platform
            </p>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}

export default function RegisterPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-zinc-50/50">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-zinc-950 border-t-transparent" />
        </div>
      }
    >
      <RegisterContent />
    </Suspense>
  );
}

