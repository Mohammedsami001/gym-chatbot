"use client";

import { useActionState } from "react";
import Link from "next/link";
import { loginAction, type LoginActionResult } from "./actions";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

interface LoginFormProps {
  callbackUrl?: string;
}

export function LoginForm({ callbackUrl = "/" }: LoginFormProps) {
  const [state, formAction, isPending] = useActionState<LoginActionResult | null, FormData>(
    loginAction,
    null
  );

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="callbackUrl" value={callbackUrl} />

      {state?.error && (
        <div
          role="alert"
          className="rounded-md border border-zinc-300 bg-zinc-100 p-3 text-xs text-zinc-900"
        >
          <p className="font-semibold">Authentication failed</p>
          <p className="mt-0.5 text-zinc-600">{state.error}</p>
        </div>
      )}

      <div className="space-y-1.5">
        <Label htmlFor="identifier" className="text-xs text-zinc-700">
          Gym Email or Slug
        </Label>
        <Input
          id="identifier"
          name="identifier"
          type="text"
          required
          autoComplete="username"
          placeholder="owner@apexfitness.com or apex-fitness"
          className="h-8 text-xs border-zinc-200"
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="password" className="text-xs text-zinc-700">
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
        {isPending ? "Signing in..." : "Sign in to Dashboard"}
      </Button>

      <div className="pt-2 text-center text-xs text-zinc-500">
        New gym owner?{" "}
        <Link href="/register" className="font-semibold text-zinc-950 hover:underline">
          Register your gym
        </Link>
      </div>
    </form>
  );
}
