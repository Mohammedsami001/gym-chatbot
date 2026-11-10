"use client";

import type { QuestionnaireConfig } from "@/lib/chatbot-schema";

interface GeneralSettingsPanelProps {
  settings: QuestionnaireConfig["settings"];
  isPending: boolean;
  onChange: (nextSettings: QuestionnaireConfig["settings"]) => void;
  onSaveDraft: () => void;
}

export function GeneralSettingsPanel({
  settings,
  isPending,
  onChange,
  onSaveDraft,
}: GeneralSettingsPanelProps) {
  return (
    <section aria-label="General Settings" className="space-y-6">
      <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs">
        <h2 className="text-base font-semibold text-zinc-900">
          WhatsApp Welcome &amp; Privacy Configuration
        </h2>
        <p className="mt-1 text-xs text-zinc-500">
          These messages are sent to new prospects when they first message your gym on WhatsApp.
        </p>

        <div className="mt-6 space-y-5">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-700">
              Gym Welcome Message <span className="text-red-500">*</span>
            </label>
            <p className="mt-0.5 text-xs text-zinc-500">
              First reply sent automatically when an inbound greeting arrives.
            </p>
            <textarea
              rows={3}
              value={settings.welcomeMessage}
              onChange={(e) =>
                onChange({
                  ...settings,
                  welcomeMessage: e.target.value,
                })
              }
              className="mt-2 w-full rounded-xl border border-zinc-300 p-3 text-sm text-zinc-900 focus:border-zinc-950 focus:ring-1 focus:ring-zinc-950"
              placeholder="Welcome to Apex Fitness!..."
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-700">
              Introductory Questionnaire Prompt
            </label>
            <p className="mt-0.5 text-xs text-zinc-500">
              Explains the purpose of the questionnaire before starting questions.
            </p>
            <textarea
              rows={2}
              value={settings.introDescription}
              onChange={(e) =>
                onChange({
                  ...settings,
                  introDescription: e.target.value,
                })
              }
              className="mt-2 w-full rounded-xl border border-zinc-300 p-3 text-sm text-zinc-900 focus:border-zinc-950 focus:ring-1 focus:ring-zinc-950"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-700">
              Privacy Notice Text
            </label>
            <p className="mt-0.5 text-xs text-zinc-500">
              Notice presented to customer explaining how their information is handled.
            </p>
            <textarea
              rows={2}
              value={settings.privacyNotice}
              onChange={(e) =>
                onChange({
                  ...settings,
                  privacyNotice: e.target.value,
                })
              }
              className="mt-2 w-full rounded-xl border border-zinc-300 p-3 text-sm text-zinc-900 focus:border-zinc-950 focus:ring-1 focus:ring-zinc-950"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-700">
              Privacy Policy URL
            </label>
            <p className="mt-0.5 text-xs text-zinc-500">
              Must begin with https:// or http://. Configured privacy notices do not substitute
              legal compliance.
            </p>
            <input
              type="url"
              value={settings.privacyPolicyUrl}
              onChange={(e) =>
                onChange({
                  ...settings,
                  privacyPolicyUrl: e.target.value,
                })
              }
              className="mt-2 w-full rounded-xl border border-zinc-300 p-2.5 text-sm text-zinc-900 focus:border-zinc-950 focus:ring-1 focus:ring-zinc-950"
              placeholder="https://example.com/privacy"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-700">
              Trial Offer Description
            </label>
            <p className="mt-0.5 text-xs text-zinc-500">
              Details the free trial pass terms when offering trial bookings.
            </p>
            <textarea
              rows={2}
              value={settings.trialOfferDescription}
              onChange={(e) =>
                onChange({
                  ...settings,
                  trialOfferDescription: e.target.value,
                })
              }
              className="mt-2 w-full rounded-xl border border-zinc-300 p-3 text-sm text-zinc-900 focus:border-zinc-950 focus:ring-1 focus:ring-zinc-950"
            />
          </div>

          <div className="pt-2">
            <button
              type="button"
              onClick={onSaveDraft}
              disabled={isPending}
              className="rounded-xl bg-zinc-950 px-5 py-2.5 text-xs font-medium text-white shadow-xs transition hover:bg-zinc-800 disabled:opacity-50"
            >
              {isPending ? "Saving..." : "Save General Settings to Draft"}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
