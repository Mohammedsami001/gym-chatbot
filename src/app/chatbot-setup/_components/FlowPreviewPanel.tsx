"use client";

import {
  isQuestionVisibleInPreview,
  validateAnswerForQuestion,
  type QuestionnaireQuestion,
} from "@/lib/chatbot-schema";

interface FlowPreviewPanelProps {
  questions: QuestionnaireQuestion[];
  previewVisibleQuestions: QuestionnaireQuestion[];
  currentPreviewQuestion: QuestionnaireQuestion | null;
  previewAnswers: Record<string, unknown>;
  previewStepIndex: number;
  previewStepError: string | null;
  previewViewMode: "step" | "all";
  onChangeViewMode: (mode: "step" | "all") => void;
  onReset: () => void;
  onUpdateAnswer: (key: string, value: unknown) => void;
  onSetStepError: (err: string | null) => void;
  onPrev: () => void;
  onNext: () => void;
}

export function FlowPreviewPanel({
  questions,
  previewVisibleQuestions,
  currentPreviewQuestion,
  previewAnswers,
  previewStepIndex,
  previewStepError,
  previewViewMode,
  onChangeViewMode,
  onReset,
  onUpdateAnswer,
  onSetStepError,
  onPrev,
  onNext,
}: FlowPreviewPanelProps) {
  return (
    <section aria-label="Interactive Preview" className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-zinc-950">Questionnaire Preview</h2>
          </div>
          <p className="mt-0.5 text-xs text-zinc-500">
            Walk through the questions as a lead would experience them. Test validations and
            conditional branches.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex rounded-xl border border-zinc-200 bg-white p-0.5 text-xs">
            <button
              type="button"
              onClick={() => onChangeViewMode("step")}
              className={`rounded-lg px-3 py-1 font-medium ${
                previewViewMode === "step" ? "bg-zinc-950 text-white" : "text-zinc-600"
              }`}
            >
              Step by Step
            </button>
            <button
              type="button"
              onClick={() => onChangeViewMode("all")}
              className={`rounded-lg px-3 py-1 font-medium ${
                previewViewMode === "all" ? "bg-zinc-950 text-white" : "text-zinc-600"
              }`}
            >
              All Questions
            </button>
          </div>

          <button
            type="button"
            onClick={onReset}
            className="rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100"
          >
            Reset Preview
          </button>
        </div>
      </div>

      {previewViewMode === "step" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2 rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs space-y-6">
            {currentPreviewQuestion ? (
              <>
                <div className="flex items-center justify-between border-b border-zinc-100 pb-4">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-zinc-950 text-xs font-bold text-white">
                      {previewStepIndex + 1}
                    </span>
                    <span className="text-xs font-medium text-zinc-500">
                      of {previewVisibleQuestions.length} visible questions
                    </span>
                  </div>
                  <span className="text-xs font-mono text-zinc-400">
                    key: {currentPreviewQuestion.key}
                  </span>
                </div>

                {currentPreviewQuestion.conditionalRule && (
                  <div className="rounded-xl bg-violet-50 p-3 text-xs text-violet-900 border border-violet-100">
                    <span className="font-semibold">Conditional Branch:</span>{" "}
                    {isQuestionVisibleInPreview(currentPreviewQuestion, previewAnswers).reason}
                  </div>
                )}

                <div>
                  <h3 className="text-lg font-semibold text-zinc-950">
                    {currentPreviewQuestion.text}
                    {currentPreviewQuestion.isRequired && (
                      <span className="ml-1 text-red-500">*</span>
                    )}
                  </h3>
                  {currentPreviewQuestion.helpText && (
                    <p className="mt-1 text-xs text-zinc-500">{currentPreviewQuestion.helpText}</p>
                  )}
                </div>

                <div className="pt-2">
                  {currentPreviewQuestion.type === "text" && (
                    <input
                      type="text"
                      value={
                        typeof previewAnswers[currentPreviewQuestion.key] === "string"
                          ? (previewAnswers[currentPreviewQuestion.key] as string)
                          : ""
                      }
                      onChange={(e) => {
                        onUpdateAnswer(currentPreviewQuestion.key, e.target.value);
                        onSetStepError(null);
                      }}
                      placeholder="Type your answer here..."
                      className="w-full rounded-xl border border-zinc-300 p-3 text-sm text-zinc-900 focus:border-zinc-950 focus:ring-1 focus:ring-zinc-950"
                    />
                  )}

                  {currentPreviewQuestion.type === "number" && (
                    <input
                      type="number"
                      value={
                        typeof previewAnswers[currentPreviewQuestion.key] === "number" ||
                        typeof previewAnswers[currentPreviewQuestion.key] === "string"
                          ? String(previewAnswers[currentPreviewQuestion.key])
                          : ""
                      }
                      onChange={(e) => {
                        onUpdateAnswer(currentPreviewQuestion.key, e.target.value);
                        onSetStepError(null);
                      }}
                      placeholder="Enter a number..."
                      className="w-full rounded-xl border border-zinc-300 p-3 text-sm text-zinc-900 focus:border-zinc-950 focus:ring-1 focus:ring-zinc-950"
                    />
                  )}

                  {currentPreviewQuestion.type === "single_choice" && (
                    <div className="space-y-2">
                      {(currentPreviewQuestion.options || []).map((opt) => {
                        const isSelected =
                          String(previewAnswers[currentPreviewQuestion.key] || "") === opt.id;
                        return (
                          <label
                            key={opt.id}
                            className={`flex items-center gap-3 rounded-xl border p-3 cursor-pointer transition ${
                              isSelected
                                ? "border-zinc-950 bg-zinc-50 text-zinc-950 font-medium"
                                : "border-zinc-200 hover:bg-zinc-50 text-zinc-700"
                            }`}
                          >
                            <input
                              type="radio"
                              name={`preview_${currentPreviewQuestion.key}`}
                              value={opt.id}
                              checked={isSelected}
                              onChange={() => {
                                onUpdateAnswer(currentPreviewQuestion.key, opt.id);
                                onSetStepError(null);
                              }}
                              className="h-4 w-4 text-zinc-950"
                            />
                            <span className="text-sm">{opt.label}</span>
                          </label>
                        );
                      })}
                    </div>
                  )}

                  {currentPreviewQuestion.type === "multiple_choice" && (
                    <div className="space-y-2">
                      {(currentPreviewQuestion.options || []).map((opt) => {
                        const rawList = previewAnswers[currentPreviewQuestion.key];
                        const selectedList: string[] = Array.isArray(rawList)
                          ? (rawList as string[])
                          : [];
                        const isChecked = selectedList.includes(opt.id);

                        return (
                          <label
                            key={opt.id}
                            className={`flex items-center gap-3 rounded-xl border p-3 cursor-pointer transition ${
                              isChecked
                                ? "border-zinc-950 bg-zinc-50 text-zinc-950 font-medium"
                                : "border-zinc-200 hover:bg-zinc-50 text-zinc-700"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={(e) => {
                                const nextList = e.target.checked
                                  ? [...selectedList, opt.id]
                                  : selectedList.filter((x) => x !== opt.id);
                                onUpdateAnswer(currentPreviewQuestion.key, nextList);
                                onSetStepError(null);
                              }}
                              className="h-4 w-4 text-zinc-950"
                            />
                            <span className="text-sm">{opt.label}</span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>

                {previewStepError && (
                  <p className="text-xs font-semibold text-red-600">{previewStepError}</p>
                )}

                <div className="flex items-center justify-between border-t border-zinc-100 pt-4">
                  <button
                    type="button"
                    onClick={onPrev}
                    disabled={previewStepIndex === 0}
                    className="rounded-xl border border-zinc-200 px-4 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-30"
                  >
                    ← Previous
                  </button>

                  {previewStepIndex < previewVisibleQuestions.length - 1 ? (
                    <button
                      type="button"
                      onClick={onNext}
                      className="rounded-xl bg-zinc-950 px-5 py-2 text-xs font-medium text-white shadow-xs hover:bg-zinc-800"
                    >
                      Next Question →
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        const val = validateAnswerForQuestion(
                          currentPreviewQuestion,
                          previewAnswers[currentPreviewQuestion.key]
                        );
                        if (!val.isValid) {
                          onSetStepError(val.error || "Please answer required question.");
                          return;
                        }
                        alert("Simulation complete! All questions answered successfully.");
                      }}
                      className="rounded-xl bg-emerald-600 px-5 py-2 text-xs font-medium text-white shadow-xs hover:bg-emerald-700"
                    >
                      Complete Preview ✓
                    </button>
                  )}
                </div>
              </>
            ) : (
              <div className="py-12 text-center">
                <p className="text-sm font-medium text-zinc-700">No active questions to preview.</p>
                <p className="mt-1 text-xs text-zinc-500">
                  Enable questions in the Questionnaire Editor tab to simulate the journey.
                </p>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs space-y-4">
            <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
              Recorded Answers Preview
            </h4>
            {Object.keys(previewAnswers).length === 0 ? (
              <p className="text-xs italic text-zinc-400">No answers recorded yet in preview.</p>
            ) : (
              <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                {Object.entries(previewAnswers).map(([k, v]) => (
                  <div key={k} className="rounded-xl bg-zinc-50 p-2.5 text-xs">
                    <p className="font-mono font-semibold text-zinc-700">{k}</p>
                    <p className="mt-0.5 text-zinc-900 font-medium">
                      {Array.isArray(v) ? v.join(", ") : String(v)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {previewViewMode === "all" && (
        <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs space-y-4">
          <h3 className="text-sm font-semibold text-zinc-900">
            Evaluation Matrix for Current Answers
          </h3>
          <div className="space-y-3">
            {questions.map((q) => {
              const evalState = isQuestionVisibleInPreview(q, previewAnswers);
              return (
                <div
                  key={q.key}
                  className={`flex flex-col sm:flex-row sm:items-center sm:justify-between rounded-xl border p-3 text-xs ${
                    evalState.isVisible
                      ? "border-emerald-200 bg-emerald-50/50 text-emerald-950"
                      : "border-zinc-200 bg-zinc-50 text-zinc-500"
                  }`}
                >
                  <div>
                    <span className="font-mono font-semibold">{q.key}</span>: {q.text}
                  </div>
                  <div className="mt-1 sm:mt-0 font-medium">
                    {evalState.isVisible ? (
                      <span className="text-emerald-700 font-bold">● Visible</span>
                    ) : (
                      <span className="text-zinc-500">○ Hidden ({evalState.reason})</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
