"use client";

import type { QuestionnaireQuestion } from "@/lib/chatbot-schema";

interface QuestionConditionalRuleSectionProps {
  questionIndex: number | null;
  question: QuestionnaireQuestion;
  allQuestions: QuestionnaireQuestion[];
  onChangeQuestion: (nextQuestion: QuestionnaireQuestion) => void;
}

export function QuestionConditionalRuleSection({
  questionIndex,
  question,
  allQuestions,
  onChangeQuestion,
}: QuestionConditionalRuleSectionProps) {
  const currentIdx = questionIndex !== null ? questionIndex : allQuestions.length;
  const precedingChoiceQuestions = allQuestions.filter(
    (q, idx) =>
      idx < currentIdx &&
      (q.type === "single_choice" || q.type === "multiple_choice") &&
      q.isEnabled
  );

  return (
    <div className="rounded-xl border border-violet-200 bg-violet-50/50 p-4 space-y-3">
      <div className="flex items-center justify-between">
        <label className="font-semibold text-violet-950">Conditional Display Rule</label>
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={Boolean(question.conditionalRule)}
            onChange={(e) => {
              if (e.target.checked) {
                if (precedingChoiceQuestions.length === 0) {
                  alert("No earlier choice questions are available to trigger this condition.");
                  return;
                }
                const firstParent = precedingChoiceQuestions[0];
                const defaultVal = firstParent.options?.[0]?.id || "";
                onChangeQuestion({
                  ...question,
                  conditionalRule: {
                    dependsOnQuestionKey: firstParent.key,
                    operator: "equals",
                    value: defaultVal,
                  },
                });
              } else {
                onChangeQuestion({
                  ...question,
                  conditionalRule: null,
                });
              }
            }}
            className="h-4 w-4 text-violet-900"
          />
          <span className="font-medium text-violet-900">Enable Condition</span>
        </label>
      </div>

      {question.conditionalRule && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 pt-2">
          <div>
            <label className="text-zinc-700 font-semibold">Depends On Question</label>
            <select
              value={question.conditionalRule.dependsOnQuestionKey}
              onChange={(e) => {
                const targetKey = e.target.value;
                const targetQ = allQuestions.find((x) => x.key === targetKey);
                const firstOpt = targetQ?.options?.[0]?.id || "";
                onChangeQuestion({
                  ...question,
                  conditionalRule: {
                    ...question.conditionalRule!,
                    dependsOnQuestionKey: targetKey,
                    value: firstOpt,
                  },
                });
              }}
              className="mt-1 w-full rounded-lg border border-zinc-300 p-2 text-zinc-900 bg-white"
            >
              {precedingChoiceQuestions.map((q) => (
                <option key={q.key} value={q.key}>
                  {q.order}. {q.key} ({q.text.slice(0, 30)}...)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-zinc-700 font-semibold">Operator</label>
            <select
              value={question.conditionalRule.operator}
              onChange={(e) => {
                const op = e.target.value as "equals" | "not_equals" | "in";
                onChangeQuestion({
                  ...question,
                  conditionalRule: {
                    ...question.conditionalRule!,
                    operator: op,
                  },
                });
              }}
              className="mt-1 w-full rounded-lg border border-zinc-300 p-2 text-zinc-900 bg-white"
            >
              <option value="equals">Equals</option>
              <option value="not_equals">Does Not Equal</option>
              <option value="in">Is One Of</option>
            </select>
          </div>

          <div>
            <label className="text-zinc-700 font-semibold">Trigger Option</label>
            {(() => {
              const parentQ = allQuestions.find(
                (x) => x.key === question.conditionalRule?.dependsOnQuestionKey
              );
              const options = parentQ?.options || [];

              return (
                <select
                  value={
                    Array.isArray(question.conditionalRule.value)
                      ? question.conditionalRule.value[0]
                      : question.conditionalRule.value
                  }
                  onChange={(e) => {
                    onChangeQuestion({
                      ...question,
                      conditionalRule: {
                        ...question.conditionalRule!,
                        value: e.target.value,
                      },
                    });
                  }}
                  className="mt-1 w-full rounded-lg border border-zinc-300 p-2 text-zinc-900 bg-white"
                >
                  {options.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label} ({opt.id})
                    </option>
                  ))}
                </select>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
}
