import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { getCurrentGym } from "@/runtime/auth";
import { LoginForm } from "./LoginForm";
import { Dumbbell } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface LoginPageProps {
  searchParams: Promise<{
    callbackUrl?: string;
  }>;
}

function getSafeCallbackUrl(url?: string): string {
  if (!url || typeof url !== "string") return "/";
  const trimmed = url.trim();
  // Must start with a single slash, not protocol-relative (//) or backslash (/\), and no URI schemes
  if (
    trimmed.startsWith("/") &&
    !trimmed.startsWith("//") &&
    !trimmed.startsWith("/\\") &&
    !trimmed.includes(":") &&
    trimmed !== "/login"
  ) {
    return trimmed;
  }
  return "/";
}

async function LoginContent({ searchParams }: LoginPageProps) {
  await connection();
  const { callbackUrl } = await searchParams;
  const safeCallback = getSafeCallbackUrl(callbackUrl);

  const auth = await getCurrentGym();
  if (auth) {
    redirect(safeCallback);
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-zinc-50/50 px-4 py-12 antialiased selection:bg-zinc-950 selection:text-white">
      <div className="w-full max-w-sm">
        <Card className="border-zinc-200 bg-white shadow-none">
          <CardHeader className="text-center pb-4">
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-lg bg-zinc-950 text-white">
              <Dumbbell className="h-5 w-5" />
            </div>
            <CardTitle className="mt-3 text-lg font-bold tracking-tight text-zinc-950">
              GymFlow Portal
            </CardTitle>
            <CardDescription className="text-xs text-zinc-500">
              Sign in with your gym credentials to access your dashboard.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <LoginForm callbackUrl={safeCallback} />
            <p className="mt-6 text-center text-[11px] text-zinc-400">
              Secure GymFlow Workspace
            </p>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}

export default function LoginPage(props: LoginPageProps) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-white text-xs font-mono text-zinc-400">
          Loading login portal...
        </div>
      }
    >
      <LoginContent {...props} />
    </Suspense>
  );
}
