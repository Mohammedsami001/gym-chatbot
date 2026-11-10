"use client";

import type { SerializedQuestionnaireVersion } from "@/lib/chatbot-schema";

interface PublishingHistoryPanelProps {
  publishedVersion: SerializedQuestionnaireVersion | null;
  draftVersion: SerializedQuestionnaireVersion;
  allVersions: SerializedQuestionnaireVersion[];
  hasUnsavedDraftEdits: boolean;
  isDraftDifferentFromPublished: boolean;
  publishValidation: { isValid: boolean; errors: string[] };
  isPending: boolean;
  onPublish: () => void;
  onResetDraft: () => void;
  onInspectVersion: (version: SerializedQuestionnaireVersion) => void;
}

export function PublishingHistoryPanel({
  publishedVersion,
  draftVersion,
  allVersions,
  hasUnsavedDraftEdits,
  isDraftDifferentFromPublished,
  publishValidation,
  isPending,
  onPublish,
  onResetDraft,
  onInspectVersion,
}: PublishingHistoryPanelProps) {
  return (
    <section aria-label="Publishing and Version History" className="space-y-6">
      <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs space-y-5">
        <div>
          <h2 className="text-base font-semibold text-zinc-900">
            Questionnaire Lifecycle &amp; Publishing
          </h2>
          <p className="mt-0.5 text-xs text-zinc-500">
            GymFlow enforces immutable versions. When you publish, the current configuration is
            frozen, and an immutable snapshot is recorded.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Live Published Version
            </p>
            <p className="mt-2 text-2xl font-bold text-zinc-950">
              {publishedVersion ? `Version ${publishedVersion.version}` : "None Published"}
            </p>
            <p className="mt-1 text-xs text-zinc-500">
              {publishedVersion?.publishedAt
                ? `Published on ${new Date(publishedVersion.publishedAt).toLocaleString()}`
                : "No published version yet. Draft is active."}
            </p>
          </div>

          <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Draft Working Version
            </p>
            <p className="mt-2 text-2xl font-bold text-zinc-950">
              Version {draftVersion.version} (Draft)
            </p>
            <p className="mt-1 text-xs text-zinc-500">
              {hasUnsavedDraftEdits
                ? "Contains unsaved working edits."
                : "Draft matches saved state."}
            </p>
          </div>
        </div>

        <div className="rounded-xl border p-4 text-xs space-y-2">
          <p className="font-semibold text-zinc-900">Publication Pre-Flight Verification:</p>
          {publishValidation.isValid ? (
            <div className="flex items-center gap-2 text-emerald-800 font-medium">
              <span className="text-emerald-600">✓</span> All questions, choices, essential fields,
              and conditional rules verified. Ready to publish!
            </div>
          ) : (
            <div className="space-y-1 text-red-700">
              <div className="font-medium">
                ⚠️ The draft contains issues that must be fixed before publishing:
              </div>
              <ul className="list-disc list-inside space-y-0.5">
                {publishValidation.errors.map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <button
            type="button"
            onClick={onPublish}
            disabled={isPending || !publishValidation.isValid}
            className="rounded-xl bg-zinc-950 px-5 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-zinc-800 disabled:opacity-50"
          >
            {isPending ? "Publishing Transaction..." : "Publish Version Now"}
          </button>

          {publishedVersion && isDraftDifferentFromPublished && (
            <button
              type="button"
              onClick={onResetDraft}
              disabled={isPending}
              className="rounded-xl border border-zinc-300 bg-white px-4 py-2.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-50"
            >
              Discard Draft &amp; Revert to Published v{publishedVersion.version}
            </button>
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs space-y-4">
        <h3 className="text-sm font-semibold text-zinc-900">
          Immutable Version History &amp; Audit Trail
        </h3>
        <p className="text-xs text-zinc-500">
          Previous published versions remain permanently immutable. Existing enquiry sessions are
          linked to the specific version they started with.
        </p>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-zinc-700">
            <thead className="border-b border-zinc-200 bg-zinc-50 text-zinc-900 font-semibold">
              <tr>
                <th className="py-2.5 px-3">Version</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3">Published Timestamp</th>
                <th className="py-2.5 px-3">Questions Count</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {allVersions.map((v) => (
                <tr key={v.id} className="hover:bg-zinc-50/50">
                  <td className="py-3 px-3 font-bold text-zinc-900">v{v.version}</td>
                  <td className="py-3 px-3">
                    <span
                      className={`inline-flex items-center rounded border px-2 py-0.5 text-[10px] font-mono font-medium ${
                        v.status === "PUBLISHED"
                          ? "bg-zinc-950 text-white border-zinc-950"
                          : "border-zinc-200 text-zinc-600 bg-zinc-50"
                      }`}
                    >
                      {v.status}
                    </span>
                  </td>
                  <td className="py-3 px-3">
                    {v.publishedAt ? new Date(v.publishedAt).toLocaleString() : "—"}
                  </td>
                  <td className="py-3 px-3">{v.config.questions.length} questions</td>
                  <td className="py-3 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => onInspectVersion(v)}
                      className="rounded-lg border border-zinc-200 px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-100"
                    >
                      Inspect Snapshot
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
