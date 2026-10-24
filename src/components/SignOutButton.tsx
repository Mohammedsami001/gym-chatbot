"use client";

import { useTransition } from "react";
import { logoutAction } from "@/app/login/actions";

export function SignOutButton({ className }: { className?: string }) {
  const [isPending, startTransition] = useTransition();

  return (
    <button
      type="button"
      onClick={() => {
        startTransition(async () => {
          await logoutAction();
        });
      }}
      disabled={isPending}
      className={
        className ??
        "rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-50"
      }
    >
      {isPending ? "Signing out..." : "Sign Out"}
    </button>
  );
}
