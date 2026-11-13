"use client";

import { useActionState } from "react";
import { updateGymProfileAction, type SettingsActionResult } from "../actions";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Building2, CheckCircle2 } from "lucide-react";

interface GymProfileCardProps {
  gym: {
    id: string;
    name: string;
    slug: string;
    contactEmail?: string | null;
    contactPhone?: string | null;
    address?: string | null;
    operatingHours?: string | null;
    description?: string | null;
  };
}

export function GymProfileCard({ gym }: GymProfileCardProps) {
  const [state, formAction, isPending] = useActionState<SettingsActionResult | null, FormData>(
    updateGymProfileAction,
    null
  );

  return (
    <Card className="border-zinc-200 shadow-xs bg-white">
      <CardHeader className="p-5 pb-3 border-b border-zinc-100">
        <div className="flex items-center gap-2">
          <Building2 className="h-4 w-4 text-zinc-900" />
          <CardTitle className="text-sm font-bold text-zinc-950">
            Gym Profile & Operating Details
          </CardTitle>
        </div>
        <CardDescription className="text-xs text-zinc-500">
          Manage your gym&apos;s physical presence, working hours, and public contact information.
        </CardDescription>
      </CardHeader>
      <CardContent className="p-5">
        <form action={formAction} className="space-y-4">
          {state?.error && (
            <div
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-900"
            >
              <p className="font-semibold">Update failed</p>
              <p className="mt-0.5 text-red-700">{state.error}</p>
            </div>
          )}

          {state?.success && (
            <div
              role="alert"
              className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 flex items-center gap-2"
            >
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
              <span>Gym profile details successfully updated.</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="name" className="text-xs font-medium text-zinc-700">
                Gym Name
              </Label>
              <Input
                id="name"
                name="name"
                defaultValue={gym.name}
                required
                className="h-8 text-xs border-zinc-200"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="gymSlug" className="text-xs font-medium text-zinc-700">
                Gym Slug (Workspace ID)
              </Label>
              <Input
                id="gymSlug"
                value={gym.slug}
                disabled
                className="h-8 text-xs border-zinc-200 bg-zinc-50 font-mono text-zinc-500 cursor-not-allowed"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="contactEmail" className="text-xs font-medium text-zinc-700">
                Contact / Billing Email
              </Label>
              <Input
                id="contactEmail"
                name="contactEmail"
                type="email"
                defaultValue={gym.contactEmail ?? ""}
                className="h-8 text-xs border-zinc-200"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="contactPhone" className="text-xs font-medium text-zinc-700">
                Contact Phone
              </Label>
              <Input
                id="contactPhone"
                name="contactPhone"
                type="tel"
                defaultValue={gym.contactPhone ?? ""}
                className="h-8 text-xs border-zinc-200"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="operatingHours" className="text-xs font-medium text-zinc-700">
              Operating Hours
            </Label>
            <Input
              id="operatingHours"
              name="operatingHours"
              defaultValue={gym.operatingHours ?? "Mon-Sat: 6:00 AM - 10:00 PM | Sun: 7:00 AM - 2:00 PM"}
              className="h-8 text-xs border-zinc-200"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="address" className="text-xs font-medium text-zinc-700">
              Physical Address
            </Label>
            <Textarea
              id="address"
              name="address"
              rows={2}
              defaultValue={gym.address ?? ""}
              placeholder="Full physical address of your gym"
              className="text-xs border-zinc-200 resize-none"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="description" className="text-xs font-medium text-zinc-700">
              Gym Description & Facilities
            </Label>
            <Textarea
              id="description"
              name="description"
              rows={2}
              defaultValue={gym.description ?? ""}
              placeholder="Highlight specializations, amenities, equipment, and trainers"
              className="text-xs border-zinc-200 resize-none"
            />
          </div>

          <div className="flex justify-end pt-2">
            <Button
              type="submit"
              disabled={isPending}
              className="h-8 bg-zinc-950 text-xs font-medium text-white hover:bg-zinc-800"
            >
              {isPending ? "Saving Changes..." : "Save Profile Changes"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

