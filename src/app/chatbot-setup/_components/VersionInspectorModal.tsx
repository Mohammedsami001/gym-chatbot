"use client";

import type { SerializedQuestionnaireVersion } from "@/lib/chatbot-schema";

interface VersionInspectorModalProps {
  version: SerializedQuestionnaireVersion;
  onClose: () => void;
}

export function VersionInspectorModal({ version, onClose }: VersionInspectorModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/40 p-4 backdrop-blur-xs">
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl space-y-4">
        <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
          <div>
            <h3 className="text-base font-semibold text-zinc-950">
              Version {version.version} Snapshot
            </h3>
            <p className="text-xs text-zinc-500">
              Status: {version.status} · Recorded at:{" "}
              {version.publishedAt
                ? new Date(version.publishedAt).toLocaleString()
                : new Date(version.createdAt).toLocaleString()}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-zinc-400 hover:text-zinc-700 text-sm font-bold"
          >
            ✕
          </button>
        </div>

        <div className="space-y-4 text-xs">
          <div className="rounded-xl bg-zinc-50 p-4 border border-zinc-200">
            <p className="font-semibold text-zinc-900">General Settings Snapshot:</p>
            <div className="mt-2 space-y-1 text-zinc-700">
              <p>
                <span className="font-medium">Welcome:</span>{" "}
                {version.config.settings.welcomeMessage}
              </p>
              <p>
                <span className="font-medium">Intro:</span>{" "}
                {version.config.settings.introDescription}
              </p>
              <p>
                <span className="font-medium">Privacy URL:</span>{" "}
                {version.config.settings.privacyPolicyUrl || "—"}
              </p>
            </div>
          </div>

          <div className="rounded-xl bg-zinc-50 p-4 border border-zinc-200">
            <p className="font-semibold text-zinc-900">
              Questions Snapshot ({version.config.questions.length} questions):
            </p>
            <div className="mt-2 divide-y divide-zinc-200 max-h-72 overflow-y-auto pr-1">
              {version.config.questions.map((q, idx) => (
                <div key={q.key} className="py-2">
                  <div className="flex items-center gap-2">
                    <span className="font-bold">{idx + 1}.</span>
                    <span className="font-mono font-semibold">{q.key}</span>
                    <span className="rounded bg-zinc-200 px-1.5 py-0.5 text-[10px]">{q.type}</span>
                    {q.isRequired && (
                      <span className="text-[10px] text-zinc-600 font-semibold">(Required)</span>
                    )}
                  </div>
                  <p className="mt-0.5 text-zinc-800">{q.text}</p>
                  {q.conditionalRule && (
                    <p className="text-[11px] text-violet-700 mt-0.5">
                      ↳ Condition: depends on {q.conditionalRule.dependsOnQuestionKey} (
                      {q.conditionalRule.operator}: {String(q.conditionalRule.value)})
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-zinc-950 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800"
          >
            Close Inspector
          </button>
        </div>
      </div>
    </div>
  );
}
