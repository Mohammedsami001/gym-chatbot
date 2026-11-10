"use client";

import {
  ESSENTIAL_QUESTION_KEYS,
  type QuestionType,
  type QuestionnaireQuestion,
} from "@/lib/chatbot-schema";
import { QuestionConditionalRuleSection } from "./QuestionConditionalRuleSection";

interface QuestionEditorModalProps {
  editingQuestion: {
    index: number | null;
    question: QuestionnaireQuestion;
  };
  allQuestions: QuestionnaireQuestion[];
  modalError: string | null;
  onChangeQuestion: (nextQuestion: QuestionnaireQuestion) => void;
  onClose: () => void;
  onSave: () => void;
}

export function QuestionEditorModal({
  editingQuestion,
  allQuestions,
  modalError,
  onChangeQuestion,
  onClose,
  onSave,
}: QuestionEditorModalProps) {
  const { index, question } = editingQuestion;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/40 p-4 backdrop-blur-xs">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl space-y-5">
        <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
          <h3 className="text-base font-semibold text-zinc-950">
            {index === null ? "Add New Question" : "Edit Question"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="text-zinc-400 hover:text-zinc-700 text-sm font-bold"
          >
            ✕
          </button>
        </div>

        {modalError && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-900">
            {modalError}
          </div>
        )}

        <div className="space-y-4 text-xs">
          <div>
            <label className="block font-semibold text-zinc-800">
              Question ID / Key <span className="text-red-500">*</span>
            </label>
            <p className="mt-0.5 text-zinc-500">
              Stable alphanumeric identifier (e.g., customer_name, fitness_goal).
            </p>
            <input
              type="text"
              value={question.key}
              disabled={
                index !== null &&
                ESSENTIAL_QUESTION_KEYS.includes(
                  question.key as (typeof ESSENTIAL_QUESTION_KEYS)[number]
                )
              }
              onChange={(e) =>
                onChangeQuestion({
                  ...question,
                  key: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""),
                })
              }
              className="mt-1 w-full rounded-xl border border-zinc-300 p-2.5 font-mono text-zinc-900 disabled:bg-zinc-100"
            />
          </div>

          <div>
            <label className="block font-semibold text-zinc-800">
              Question Text <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={question.text}
              onChange={(e) =>
                onChangeQuestion({
                  ...question,
                  text: e.target.value,
                })
              }
              className="mt-1 w-full rounded-xl border border-zinc-300 p-2.5 text-zinc-900"
              placeholder="e.g., What is your primary fitness goal?"
            />
          </div>

          <div>
            <label className="block font-semibold text-zinc-800">Help / Subtitle Text</label>
            <input
              type="text"
              value={question.helpText || ""}
              onChange={(e) =>
                onChangeQuestion({
                  ...question,
                  helpText: e.target.value,
                })
              }
              className="mt-1 w-full rounded-xl border border-zinc-300 p-2.5 text-zinc-900"
              placeholder="Optional guidance for user"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block font-semibold text-zinc-800">Question Type</label>
              <select
                value={question.type}
                onChange={(e) => {
                  const newType = e.target.value as QuestionType;
                  onChangeQuestion({
                    ...question,
                    type: newType,
                    options:
                      newType === "single_choice" || newType === "multiple_choice"
                        ? question.options || [{ id: "option_1", label: "Option 1" }]
                        : undefined,
                  });
                }}
                className="mt-1 w-full rounded-xl border border-zinc-300 p-2.5 text-zinc-900 bg-white"
              >
                <option value="text">Text</option>
                <option value="number">Number</option>
                <option value="single_choice">Single Choice</option>
                <option value="multiple_choice">Multiple Choice</option>
              </select>
            </div>

            <div className="flex items-center gap-6 pt-5">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={question.isRequired}
                  onChange={(e) =>
                    onChangeQuestion({
                      ...question,
                      isRequired: e.target.checked,
                    })
                  }
                  className="h-4 w-4 text-zinc-950"
                />
                <span className="font-medium text-zinc-800">Required Question</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={question.isEnabled}
                  onChange={(e) =>
                    onChangeQuestion({
                      ...question,
                      isEnabled: e.target.checked,
                    })
                  }
                  className="h-4 w-4 text-zinc-950"
                />
                <span className="font-medium text-zinc-800">Enabled</span>
              </label>
            </div>
          </div>

          {(question.type === "single_choice" || question.type === "multiple_choice") && (
            <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <label className="font-semibold text-zinc-900">
                  Answer Options ({question.options?.length || 0})
                </label>
                <button
                  type="button"
                  onClick={() => {
                    const currentOpts = question.options || [];
                    const nextNum = currentOpts.length + 1;
                    onChangeQuestion({
                      ...question,
                      options: [
                        ...currentOpts,
                        { id: `opt_${nextNum}`, label: `Option ${nextNum}` },
                      ],
                    });
                  }}
                  className="text-xs font-semibold text-zinc-900 hover:underline"
                >
                  + Add Option
                </button>
              </div>

              <div className="space-y-2">
                {(question.options || []).map((opt, optIdx) => (
                  <div key={optIdx} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={opt.id}
                      placeholder="ID (e.g. monthly)"
                      onChange={(e) => {
                        const newOpts = [...(question.options || [])];
                        newOpts[optIdx] = {
                          ...opt,
                          id: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""),
                        };
                        onChangeQuestion({ ...question, options: newOpts });
                      }}
                      className="w-1/3 rounded-lg border border-zinc-300 p-2 font-mono text-zinc-900 bg-white"
                    />
                    <input
                      type="text"
                      value={opt.label}
                      placeholder="Display Label (e.g. Monthly)"
                      onChange={(e) => {
                        const newOpts = [...(question.options || [])];
                        newOpts[optIdx] = { ...opt, label: e.target.value };
                        onChangeQuestion({ ...question, options: newOpts });
                      }}
                      className="flex-1 rounded-lg border border-zinc-300 p-2 text-zinc-900 bg-white"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const newOpts = (question.options || []).filter((_, i) => i !== optIdx);
                        onChangeQuestion({ ...question, options: newOpts });
                      }}
                      className="text-red-500 hover:text-red-700 px-1 font-bold"
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {question.type === "number" && (
            <div className="grid grid-cols-2 gap-4 rounded-xl border border-zinc-200 bg-zinc-50 p-4">
              <div>
                <label className="font-semibold text-zinc-800">Minimum Value</label>
                <input
                  type="number"
                  value={question.constraints?.minValue ?? ""}
                  onChange={(e) => {
                    const val = e.target.value === "" ? undefined : Number(e.target.value);
                    onChangeQuestion({
                      ...question,
                      constraints: {
                        ...question.constraints,
                        minValue: val,
                      },
                    });
                  }}
                  className="mt-1 w-full rounded-lg border border-zinc-300 p-2 text-zinc-900 bg-white"
                />
              </div>
              <div>
                <label className="font-semibold text-zinc-800">Maximum Value</label>
                <input
                  type="number"
                  value={question.constraints?.maxValue ?? ""}
                  onChange={(e) => {
                    const val = e.target.value === "" ? undefined : Number(e.target.value);
                    onChangeQuestion({
                      ...question,
                      constraints: {
                        ...question.constraints,
                        maxValue: val,
                      },
                    });
                  }}
                  className="mt-1 w-full rounded-lg border border-zinc-300 p-2 text-zinc-900 bg-white"
                />
              </div>
            </div>
          )}

          <QuestionConditionalRuleSection
            questionIndex={index}
            question={question}
            allQuestions={allQuestions}
            onChangeQuestion={onChangeQuestion}
          />
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-zinc-100 pt-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-zinc-300 px-4 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-100"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onSave}
            className="rounded-xl bg-zinc-950 px-5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-zinc-800"
          >
            Apply to Questionnaire
          </button>
        </div>
      </div>
    </div>
  );
}
