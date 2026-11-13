"use client";

import { useActionState } from "react";
import Link from "next/link";
import { registerGymAction, type RegisterActionResult } from "./actions";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

export function RegisterForm() {
  const [state, formAction, isPending] = useActionState<RegisterActionResult | null, FormData>(
    registerGymAction,
    null
  );

  return (
    <form action={formAction} className="space-y-4">
      {state?.error && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-900"
        >
          <p className="font-semibold">Registration error</p>
          <p className="mt-0.5 text-red-700">{state.error}</p>
        </div>
      )}

      <div className="space-y-1.5">
        <Label htmlFor="gymName" className="text-xs font-medium text-zinc-700">
          Gym or Fitness Center Name
        </Label>
        <Input
          id="gymName"
          name="gymName"
          type="text"
          required
          placeholder="e.g. Iron Peak Fitness"
          className="h-8 text-xs border-zinc-200"
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="ownerName" className="text-xs font-medium text-zinc-700">
          Your Full Name (Owner)
        </Label>
        <Input
          id="ownerName"
          name="ownerName"
          type="text"
          required
          placeholder="e.g. John Doe"
          className="h-8 text-xs border-zinc-200"
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="email" className="text-xs font-medium text-zinc-700">
          Work / Business Email
        </Label>
        <Input
          id="email"
          name="email"
          type="email"
          required
          autoComplete="email"
          placeholder="owner@yourgym.com"
          className="h-8 text-xs border-zinc-200"
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="contactPhone" className="text-xs font-medium text-zinc-700">
          WhatsApp Business / Contact Number
        </Label>
        <Input
          id="contactPhone"
          name="contactPhone"
          type="tel"
          placeholder="+91 98765 43210"
          className="h-8 text-xs border-zinc-200"
        />
        <p className="text-[11px] text-zinc-400">
          This number will be connected to your gym&apos;s WhatsApp chatbot.
        </p>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="password" className="text-xs font-medium text-zinc-700">
          Password (at least 8 characters)
        </Label>
        <Input
          id="password"
          name="password"
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          placeholder="••••••••••••"
          className="h-8 text-xs border-zinc-200"
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="confirmPassword" className="text-xs font-medium text-zinc-700">
          Confirm Password
        </Label>
        <Input
          id="confirmPassword"
          name="confirmPassword"
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          placeholder="••••••••••••"
          className="h-8 text-xs border-zinc-200"
        />
      </div>

      <Button
        type="submit"
        disabled={isPending}
        className="h-8 w-full bg-zinc-950 text-xs font-medium text-white hover:bg-zinc-800"
      >
        {isPending ? "Setting up your workspace..." : "Create Gym Workspace"}
      </Button>

      <div className="pt-2 text-center text-xs text-zinc-500">
        Already have an account?{" "}
        <Link href="/login" className="font-semibold text-zinc-950 hover:underline">
          Sign In
        </Link>
      </div>
    </form>
  );
}

