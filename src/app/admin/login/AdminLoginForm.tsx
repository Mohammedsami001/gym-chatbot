"use client";

import { useActionState } from "react";
import { superAdminLoginAction, type AdminLoginActionResult } from "./actions";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

interface AdminLoginFormProps {
  callbackUrl?: string;
}

export function AdminLoginForm({ callbackUrl = "/admin" }: AdminLoginFormProps) {
  const [state, formAction, isPending] = useActionState<AdminLoginActionResult | null, FormData>(
    superAdminLoginAction,
    null
  );

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="callbackUrl" value={callbackUrl} />

      {state?.error && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-900"
        >
          <p className="font-semibold">Authentication failed</p>
          <p className="mt-0.5 text-red-700">{state.error}</p>
        </div>
      )}

      <div className="space-y-1.5">
        <Label htmlFor="email" className="text-xs font-medium text-zinc-700">
          Admin Email
        </Label>
        <Input
          id="email"
          name="email"
          type="email"
          required
          autoComplete="email"
          placeholder="admin@gymflow.com"
          className="h-8 text-xs border-zinc-200"
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="password" className="text-xs font-medium text-zinc-700">
          Password
        </Label>
        <Input
          id="password"
          name="password"
          type="password"
          required
          autoComplete="current-password"
          placeholder="••••••••••••"
          className="h-8 text-xs border-zinc-200"
        />
      </div>

      <Button
        type="submit"
        disabled={isPending}
        className="w-full h-8 text-xs bg-zinc-950 text-white hover:bg-zinc-800 transition shadow-none"
      >
        {isPending ? "Verifying..." : "Sign in to Platform Console"}
      </Button>
    </form>
  );
}

