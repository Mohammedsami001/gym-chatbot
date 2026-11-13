import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { getCurrentGym } from "@/runtime/auth";
import { AdminLoginForm } from "./AdminLoginForm";
import { ShieldAlert } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface AdminLoginPageProps {
  searchParams: Promise<{
    callbackUrl?: string;
  }>;
}

async function AdminLoginContent({ searchParams }: AdminLoginPageProps) {
  await connection();
  const { callbackUrl } = await searchParams;
  const safeCallback =
    callbackUrl && callbackUrl.startsWith("/admin") && !callbackUrl.startsWith("//")
      ? callbackUrl
      : "/admin";

  const auth = await getCurrentGym();
  if (auth && auth.account.role === "SUPERADMIN") {
    redirect(safeCallback);
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-zinc-950 px-4 py-12 antialiased selection:bg-zinc-800 selection:text-white">
      <div className="w-full max-w-sm">
        <Card className="border-zinc-800 bg-zinc-900 text-white shadow-xl">
          <CardHeader className="text-center pb-4">
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-lg bg-zinc-800 text-zinc-200 border border-zinc-700">
              <ShieldAlert className="h-5 w-5 text-amber-400" />
            </div>
            <CardTitle className="mt-3 text-lg font-bold tracking-tight text-white">
              Platform Admin Console
            </CardTitle>
            <CardDescription className="text-xs text-zinc-400">
              Multi-tenant operations, gym provisioning, and BotSailor routing management.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <AdminLoginForm callbackUrl={safeCallback} />
            <p className="mt-6 text-center text-[11px] text-zinc-500">
              Restricted Access • Internal Operations Only
            </p>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}

export default function AdminLoginPage(props: AdminLoginPageProps) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-zinc-950 text-white">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-white border-t-transparent" />
        </div>
      }
    >
      <AdminLoginContent {...props} />
    </Suspense>
  );
}

