"use client";

import { useState, useActionState, useTransition } from "react";
import {
  updateIntegrationStatusAction,
  regenerateWebhookTokenAction,
  type SuperAdminActionResult,
} from "../actions";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { KeyRound, RefreshCw, CheckCircle2, ShieldAlert } from "lucide-react";

export interface BotSailorIntegrationModalData {
  id: string;
  gymId: string;
  gymName: string;
  gymSlug: string;
  status: string;
  phoneE164: string | null;
  displayPhoneNumber: string | null;
  metaPortfolioId: string | null;
  wabaId: string | null;
  botId: string | null;
  webhookTokenPrefix: string;
  adminNotes: string | null;
}

interface BotSailorSetupModalProps {
  integration: BotSailorIntegrationModalData | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function BotSailorSetupModal({
  integration,
  open,
  onOpenChange,
}: BotSailorSetupModalProps) {
  const [newRawToken, setNewRawToken] = useState<string | null>(null);
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [isRegenerating, startRegenerateTransition] = useTransition();

  const [state, formAction, isPending] = useActionState<SuperAdminActionResult | null, FormData>(
    updateIntegrationStatusAction,
    null
  );

  if (!integration) return null;

  const handleRegenerateToken = () => {
    if (!confirm(`Are you sure you want to regenerate the webhook secret for ${integration.gymName}? The old secret will immediately stop working.`)) {
      return;
    }
    setTokenError(null);
    startRegenerateTransition(async () => {
      const res = await regenerateWebhookTokenAction(integration.gymId);
      if (res.success && res.rawToken) {
        setNewRawToken(res.rawToken);
      } else {
        setTokenError(res.error || "Failed to regenerate token.");
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl bg-white border-zinc-200 max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center justify-between">
            <DialogTitle className="text-base font-bold text-zinc-950">
              BotSailor Integration Setup
            </DialogTitle>
            <Badge variant="outline" className="text-[10px] font-mono">
              {integration.gymSlug}
            </Badge>
          </div>
          <DialogDescription className="text-xs text-zinc-500">
            Configure central BotSailor routing and guided Meta authorization status for {integration.gymName}.
          </DialogDescription>
        </DialogHeader>

        <form action={formAction} className="space-y-4 py-2">
          <input type="hidden" name="gymId" value={integration.gymId} />

          {state?.error && (
            <div
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 p-2.5 text-xs text-red-900"
            >
              <p className="font-semibold">Update failed</p>
              <p className="mt-0.5 text-red-700">{state.error}</p>
            </div>
          )}

          {state?.success && (
            <div
              role="alert"
              className="rounded-md border border-emerald-200 bg-emerald-50 p-2.5 text-xs text-emerald-900 flex items-center gap-2"
            >
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
              <span>Integration settings saved successfully.</span>
            </div>
          )}

          {/* Integration Status Dropdown */}
          <div className="space-y-1.5">
            <Label htmlFor="status" className="text-xs font-medium text-zinc-700">
              Guided Lifecycle Status
            </Label>
            <Select name="status" defaultValue={integration.status}>
              <SelectTrigger className="h-8 text-xs border-zinc-200">
                <SelectValue placeholder="Select status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="REQUESTED" className="text-xs">
                  REQUESTED — New onboarding request from gym
                </SelectItem>
                <SelectItem value="AWAITING_META_AUTHORIZATION" className="text-xs">
                  AWAITING_META_AUTHORIZATION — Coordinated with owner, awaiting Meta approval
                </SelectItem>
                <SelectItem value="META_AUTHORIZED" className="text-xs">
                  META_AUTHORIZED — Meta partner authorization complete
                </SelectItem>
                <SelectItem value="BOTSAILOR_SETUP" className="text-xs">
                  BOTSAILOR_SETUP — Configuring bot and webhook in central account
                </SelectItem>
                <SelectItem value="TESTING" className="text-xs">
                  TESTING — Verifying end-to-end messaging and trial booking
                </SelectItem>
                <SelectItem value="CONNECTED" className="text-xs">
                  CONNECTED — Active and operational in production
                </SelectItem>
                <SelectItem value="FAILED" className="text-xs">
                  FAILED — Onboarding or authorization failure
                </SelectItem>
                <SelectItem value="DISCONNECTED" className="text-xs">
                  DISCONNECTED — Suspended or unlinked
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="phoneE164" className="text-xs font-medium text-zinc-700">
                WhatsApp Phone Number (E.164)
              </Label>
              <Input
                id="phoneE164"
                name="phoneE164"
                defaultValue={integration.phoneE164 ?? ""}
                placeholder="+919876543210"
                className="h-8 text-xs border-zinc-200"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="botId" className="text-xs font-medium text-zinc-700">
                Central BotSailor Bot ID
              </Label>
              <Input
                id="botId"
                name="botId"
                defaultValue={integration.botId ?? ""}
                placeholder="e.g. 10429"
                className="h-8 text-xs border-zinc-200"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="wabaId" className="text-xs font-medium text-zinc-700">
                WhatsApp Business Account (WABA) ID
              </Label>
              <Input
                id="wabaId"
                name="wabaId"
                defaultValue={integration.wabaId ?? ""}
                placeholder="e.g. 109823485729102"
                className="h-8 text-xs border-zinc-200"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="metaPortfolioId" className="text-xs font-medium text-zinc-700">
                Meta Business Portfolio ID
              </Label>
              <Input
                id="metaPortfolioId"
                name="metaPortfolioId"
                defaultValue={integration.metaPortfolioId ?? ""}
                placeholder="e.g. 883920194829103"
                className="h-8 text-xs border-zinc-200"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="adminNotes" className="text-xs font-medium text-zinc-700">
              Admin Notes & Instructions for Gym Owner
            </Label>
            <Textarea
              id="adminNotes"
              name="adminNotes"
              rows={2}
              defaultValue={integration.adminNotes ?? ""}
              placeholder="e.g. Meta verification pending; please accept partner request in Meta Business Suite."
              className="text-xs border-zinc-200 resize-none"
            />
            <p className="text-[11px] text-zinc-400">
              These notes are displayed on the gym owner&apos;s Settings page.
            </p>
          </div>

          {/* Webhook Token Management */}
          <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-800">
                <KeyRound className="h-3.5 w-3.5 text-zinc-600" />
                Dedicated Webhook Authentication Secret
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleRegenerateToken}
                disabled={isRegenerating}
                className="h-7 text-[11px] border-zinc-200"
              >
                <RefreshCw className={`h-3 w-3 mr-1 ${isRegenerating ? "animate-spin" : ""}`} />
                Regenerate Token
              </Button>
            </div>

            <div className="text-[11px] text-zinc-600">
              Current Token Prefix:{" "}
              <code className="font-mono font-bold text-zinc-800">
                {integration.webhookTokenPrefix}••••••••••••
              </code>
            </div>

            {tokenError && (
              <p className="text-[11px] text-red-600 font-medium">{tokenError}</p>
            )}

            {newRawToken && (
              <div className="rounded border border-amber-200 bg-amber-50 p-2.5 text-xs space-y-1 text-amber-900">
                <div className="flex items-center gap-1 font-semibold">
                  <ShieldAlert className="h-3.5 w-3.5 text-amber-600" />
                  New Raw Secret Generated (Copy Now — Not Saved in Plaintext):
                </div>
                <div className="p-1.5 bg-white rounded border border-amber-200 font-mono text-[11px] select-all break-all text-zinc-900">
                  {newRawToken}
                </div>
                <p className="text-[10px] text-amber-700">
                  Configure this secret in BotSailor outbound webhook settings for {integration.gymSlug}.
                </p>
              </div>
            )}
          </div>

          <DialogFooter className="gap-2 sm:gap-0 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="h-8 text-xs"
            >
              Close
            </Button>
            <Button
              type="submit"
              disabled={isPending}
              className="h-8 bg-zinc-950 text-xs text-white hover:bg-zinc-800"
            >
              {isPending ? "Saving..." : "Save Integration"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

