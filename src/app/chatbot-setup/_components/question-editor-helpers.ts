import { ESSENTIAL_QUESTION_KEYS, type QuestionnaireQuestion } from "@/lib/chatbot-schema";

export function isEssentialQuestionKey(key: string): boolean {
  return ESSENTIAL_QUESTION_KEYS.includes(key as (typeof ESSENTIAL_QUESTION_KEYS)[number]);
}

export function reorderQuestionsList(
  questions: QuestionnaireQuestion[],
  index: number,
  direction: "up" | "down"
): QuestionnaireQuestion[] | null {
  const targetIndex = direction === "up" ? index - 1 : index + 1;
  if (targetIndex < 0 || targetIndex >= questions.length) return null;

  const copy = [...questions];
  const [moved] = copy.splice(index, 1);
  copy.splice(targetIndex, 0, moved);
  return copy.map((q, idx) => ({ ...q, order: idx + 1 }));
}

export function duplicateQuestionInList(
  questions: QuestionnaireQuestion[],
  index: number
): QuestionnaireQuestion[] {
  const original = questions[index];
  const newKey = `${original.key}_copy_${Date.now().toString().slice(-4)}`;
  const duplicated: QuestionnaireQuestion = {
    ...original,
    key: newKey,
    text: `${original.text} (Copy)`,
    order: questions.length + 1,
    conditionalRule: null,
  };
  return [...questions, duplicated];
}

export function createBlankQuestionDraft(order: number): QuestionnaireQuestion {
  return {
    key: `custom_${Date.now().toString().slice(-4)}`,
    text: "",
    helpText: "",
    type: "text",
    isRequired: false,
    isEnabled: true,
    order,
    options: [
      { id: "option_1", label: "Option 1" },
      { id: "option_2", label: "Option 2" },
    ],
    constraints: {},
    conditionalRule: null,
  };
}

export function applyEditedQuestion(
  questions: QuestionnaireQuestion[],
  index: number | null,
  draft: QuestionnaireQuestion
): { ok: true; questions: QuestionnaireQuestion[] } | { ok: false; error: string } {
  const cleanKey = draft.key.trim().toLowerCase();
  if (!cleanKey || !/^[a-z0-9_]+$/.test(cleanKey)) {
    return {
      ok: false,
      error: "Question ID must contain only lowercase letters, numbers, and underscores.",
    };
  }

  const keyExists = questions.some(
    (q, idx) => q.key === cleanKey && (index === null || idx !== index)
  );
  if (keyExists) {
    return { ok: false, error: `A question with ID "${cleanKey}" already exists.` };
  }

  if (!draft.text.trim()) {
    return { ok: false, error: "Question prompt text is required." };
  }

  if (draft.type === "single_choice" || draft.type === "multiple_choice") {
    if (!draft.options || draft.options.length === 0) {
      return { ok: false, error: "Choice questions must have at least one option." };
    }
    for (const opt of draft.options) {
      if (!opt.id.trim() || !opt.label.trim()) {
        return {
          ok: false,
          error: "All answer options must have a valid identifier and display label.",
        };
      }
    }
  }

  if (
    draft.type === "number" &&
    draft.constraints?.minValue !== undefined &&
    draft.constraints?.maxValue !== undefined &&
    draft.constraints.minValue > draft.constraints.maxValue
  ) {
    return { ok: false, error: "Minimum value cannot be greater than Maximum value." };
  }

  const updatedQ: QuestionnaireQuestion = {
    ...draft,
    key: cleanKey,
    text: draft.text.trim(),
  };

  const nextList = [...questions];
  if (index === null) {
    nextList.push(updatedQ);
  } else {
    nextList[index] = updatedQ;
  }

  return {
    ok: true,
    questions: nextList.map((q, idx) => ({ ...q, order: idx + 1 })),
  };
}
