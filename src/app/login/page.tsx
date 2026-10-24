import { Suspense } from "react";
import { connection } from "next/server";
import { LoginForm } from "./LoginForm";

interface LoginPageProps {
  searchParams: Promise<{
    callbackUrl?: string;
  }>;
}

async function LoginContent({ searchParams }: LoginPageProps) {
  await connection();
  const { callbackUrl } = await searchParams;

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-zinc-50 px-4 py-12 sm:px-6 lg:px-8">
      <div className="w-full max-w-md">
        <div className="rounded-2xl border border-zinc-200 bg-white p-8 shadow-sm">
          <div className="text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-zinc-950 text-xl font-bold text-white shadow-sm">
              G
            </div>
            <h1 className="mt-4 text-2xl font-bold tracking-tight text-zinc-900">
              GymFlow Dashboard
            </h1>
            <p className="mt-2 text-sm text-zinc-500">
              Sign in to manage enquiries, leads, plans, and chatbot settings.
            </p>
          </div>

          <LoginForm callbackUrl={callbackUrl} />

          <div className="mt-6 border-t border-zinc-100 pt-6 text-center text-xs text-zinc-400">
            Protected gym owner portal · Multi-tenant isolated workspace
          </div>
        </div>
      </div>
    </main>
  );
}

export default function LoginPage(props: LoginPageProps) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-zinc-50 text-sm text-zinc-500">
          Loading login portal...
        </div>
      }
    >
      <LoginContent {...props} />
    </Suspense>
  );
}
