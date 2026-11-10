"use client";

import { ESSENTIAL_QUESTION_KEYS, type QuestionnaireQuestion } from "@/lib/chatbot-schema";

interface QuestionListPanelProps {
  questions: QuestionnaireQuestion[];
  validationErrors: string[];
  isValid: boolean;
  onAddNew: () => void;
  onMove: (index: number, direction: "up" | "down") => void;
  onEdit: (index: number) => void;
  onDuplicate: (index: number) => void;
  onToggleEnabled: (index: number) => void;
  onDelete: (index: number) => void;
}

export function QuestionListPanel({
  questions,
  validationErrors,
  isValid,
  onAddNew,
  onMove,
  onEdit,
  onDuplicate,
  onToggleEnabled,
  onDelete,
}: QuestionListPanelProps) {
  return (
    <section aria-label="Questionnaire Editor" className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-zinc-900">Questionnaire Flow &amp; Rules</h2>
          <p className="mt-0.5 text-xs text-zinc-500">
            Questions are asked sequentially. Conditional follow-ups appear dynamically based on
            user choices.
          </p>
        </div>
        <button
          type="button"
          onClick={onAddNew}
          className="rounded-xl bg-zinc-950 px-4 py-2 text-xs font-medium text-white shadow-xs transition hover:bg-zinc-800"
        >
          + Add New Question
        </button>
      </div>

      {!isValid && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
          <p className="font-semibold">Draft Structure Issues:</p>
          <ul className="mt-1 list-disc list-inside space-y-0.5">
            {validationErrors.map((err, i) => (
              <li key={i}>{err}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="space-y-3">
        {questions.map((q, idx) => {
          const isEssential = ESSENTIAL_QUESTION_KEYS.includes(
            q.key as (typeof ESSENTIAL_QUESTION_KEYS)[number]
          );
          const parentQuestion = q.conditionalRule
            ? questions.find((x) => x.key === q.conditionalRule?.dependsOnQuestionKey)
            : null;

          return (
            <div
              key={q.key}
              className={`rounded-2xl border p-4.5 transition ${
                q.isEnabled
                  ? "border-zinc-200 bg-white shadow-xs"
                  : "border-zinc-200/60 bg-zinc-50/70 opacity-75"
              }`}
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="space-y-1.5 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-zinc-100 text-xs font-bold text-zinc-700">
                      {idx + 1}
                    </span>
                    <code className="rounded bg-zinc-100 px-2 py-0.5 text-xs font-mono font-semibold text-zinc-800">
                      {q.key}
                    </code>
                    <span className="inline-flex items-center rounded-full bg-zinc-100 px-2.5 py-0.5 text-[11px] font-medium text-zinc-700 capitalize">
                      {q.type.replace("_", " ")}
                    </span>
                    {q.isRequired ? (
                      <span className="inline-flex items-center rounded-full bg-zinc-950 px-2 py-0.5 text-[10px] font-semibold text-white">
                        Required
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-full bg-zinc-200 px-2 py-0.5 text-[10px] font-medium text-zinc-600">
                        Optional
                      </span>
                    )}
                    {!q.isEnabled && (
                      <span className="inline-flex items-center rounded border border-zinc-200 bg-zinc-100 px-2 py-0.5 text-[10px] font-mono text-zinc-400">
                        Disabled
                      </span>
                    )}
                    {isEssential && (
                      <span className="inline-flex items-center rounded border border-zinc-950 bg-zinc-950 px-2 py-0.5 text-[10px] font-mono font-medium text-white">
                        Essential Field
                      </span>
                    )}
                  </div>

                  <p className="text-sm font-semibold text-zinc-950">{q.text}</p>
                  {q.helpText && <p className="text-xs text-zinc-500">{q.helpText}</p>}

                  {(q.type === "single_choice" || q.type === "multiple_choice") && q.options && (
                    <div className="mt-2 flex flex-wrap gap-1.5 pt-1">
                      {q.options.map((opt) => (
                        <span
                          key={opt.id}
                          className="rounded border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-[11px] text-zinc-700 font-mono"
                        >
                          {opt.label}
                        </span>
                      ))}
                    </div>
                  )}

                  {q.conditionalRule && (
                    <div className="mt-2 rounded-lg border border-zinc-200 bg-zinc-50 p-2.5 text-xs text-zinc-800">
                      <span className="font-semibold text-zinc-950">Conditional Follow-up:</span>{" "}
                      Triggers when{" "}
                      <span className="font-mono font-medium">
                        {q.conditionalRule.dependsOnQuestionKey}
                      </span>{" "}
                      {q.conditionalRule.operator === "equals" && "is"}
                      {q.conditionalRule.operator === "not_equals" && "is not"}
                      {q.conditionalRule.operator === "in" && "is one of"}{" "}
                      <span className="font-semibold font-mono">
                        {Array.isArray(q.conditionalRule.value)
                          ? q.conditionalRule.value.join(", ")
                          : q.conditionalRule.value}
                      </span>
                      {!parentQuestion && (
                        <span className="ml-2 font-medium text-zinc-500">
                          (Parent question not found)
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 self-start">
                  <button
                    type="button"
                    onClick={() => onMove(idx, "up")}
                    disabled={idx === 0}
                    title="Move Up"
                    className="rounded border border-zinc-200 p-1.5 text-xs text-zinc-600 hover:bg-zinc-100 disabled:opacity-30"
                  >
                    ▲
                  </button>
                  <button
                    type="button"
                    onClick={() => onMove(idx, "down")}
                    disabled={idx === questions.length - 1}
                    title="Move Down"
                    className="rounded border border-zinc-200 p-1.5 text-xs text-zinc-600 hover:bg-zinc-100 disabled:opacity-30"
                  >
                    ▼
                  </button>
                  <button
                    type="button"
                    onClick={() => onEdit(idx)}
                    className="rounded border border-zinc-200 px-2.5 py-1 text-xs font-medium text-zinc-800 hover:bg-zinc-100"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => onDuplicate(idx)}
                    className="rounded border border-zinc-200 px-2.5 py-1 text-xs font-medium text-zinc-800 hover:bg-zinc-100"
                  >
                    Duplicate
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleEnabled(idx)}
                    disabled={isEssential && q.isEnabled}
                    className={`rounded border px-2.5 py-1 text-xs font-medium ${
                      q.isEnabled
                        ? "border-zinc-200 text-zinc-700 hover:bg-zinc-100"
                        : "border-zinc-950 text-white bg-zinc-950 hover:bg-zinc-800"
                    }`}
                  >
                    {q.isEnabled ? "Disable" : "Enable"}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(idx)}
                    disabled={isEssential}
                    title={
                      isEssential
                        ? "Essential journey questions cannot be deleted"
                        : "Delete question"
                    }
                    className="rounded border border-zinc-200 px-2 py-1 text-xs font-medium text-zinc-500 hover:text-zinc-950 hover:bg-zinc-100 disabled:opacity-30"
                  >
                    Delete
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="pt-2">
        <button
          type="button"
          onClick={onAddNew}
          className="w-full rounded-2xl border-2 border-dashed border-zinc-300 py-3 text-xs font-medium text-zinc-600 transition hover:border-zinc-400 hover:bg-zinc-50"
        >
          + Add Another Question
        </button>
      </div>
    </section>
  );
}
