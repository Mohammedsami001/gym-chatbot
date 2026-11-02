import type {
  QuestionnaireConfig,
  QuestionnaireQuestion,
} from "@/lib/chatbot-schema";
import {
  isQuestionVisibleInPreview,
  validateAnswerForQuestion,
} from "@/lib/chatbot-schema";
import type { OutboundMessage } from "./types";

/**
 * Returns all enabled questions sorted by order.
 */
export function getSortedEnabledQuestions(
  config: QuestionnaireConfig
): QuestionnaireQuestion[] {
  return [...config.questions]
    .filter((q) => q.isEnabled)
    .sort((a, b) => a.order - b.order);
}

/**
 * Returns only the questions that are currently applicable (enabled & condition met)
 * based on current recorded answers.
 */
export function getApplicableQuestions(
  config: QuestionnaireConfig,
  currentAnswers: Record<string, unknown>
): QuestionnaireQuestion[] {
  const sorted = getSortedEnabledQuestions(config);
  return sorted.filter((q) => {
    return isQuestionVisibleInPreview(q, currentAnswers).isVisible;
  });
}

/**
 * Finds the next unanswered applicable question.
 */
export function findNextApplicableQuestion(
  config: QuestionnaireConfig,
  currentAnswers: Record<string, unknown>,
  afterQuestionKey?: string | null
): QuestionnaireQuestion | null {
  const applicable = getApplicableQuestions(config, currentAnswers);

  if (!afterQuestionKey) {
    // Return first unanswered question
    return applicable.find((q) => !(q.key in currentAnswers)) || null;
  }

  const currentIndex = applicable.findIndex((q) => q.key === afterQuestionKey);
  if (currentIndex === -1) {
    return applicable.find((q) => !(q.key in currentAnswers)) || null;
  }

  // Look for next question after currentIndex
  for (let i = currentIndex + 1; i < applicable.length; i++) {
    const q = applicable[i];
    if (!(q.key in currentAnswers)) {
      return q;
    }
  }

  return null;
}

/**
 * Finds the previous applicable question (for BACK command).
 */
export function findPreviousApplicableQuestion(
  config: QuestionnaireConfig,
  currentAnswers: Record<string, unknown>,
  currentQuestionKey: string | null
): QuestionnaireQuestion | null {
  const applicable = getApplicableQuestions(config, currentAnswers);
  if (applicable.length === 0) return null;

  if (!currentQuestionKey) {
    return applicable[applicable.length - 1] || null;
  }

  const currentIndex = applicable.findIndex((q) => q.key === currentQuestionKey);
  if (currentIndex <= 0) {
    // Already at first question
    return null;
  }

  return applicable[currentIndex - 1];
}

/**
 * Formats a question into a user-friendly WhatsApp message.
 */
export function formatQuestionPrompt(
  question: QuestionnaireQuestion,
  stepNumber?: number,
  totalSteps?: number
): OutboundMessage {
  const lines: string[] = [];

  const prefix =
    stepNumber && totalSteps ? `*Question ${stepNumber} of ${totalSteps}*\n` : "";
  lines.push(`${prefix}*${question.text}*`);

  if (question.helpText) {
    lines.push(`_${question.helpText}_`);
  }

  const quickReplies: string[] = [];

  if (question.type === "single_choice" || question.type === "multiple_choice") {
    lines.push("");
    (question.options || []).forEach((opt, idx) => {
      const num = idx + 1;
      lines.push(`${num}. ${opt.label}`);
      quickReplies.push(opt.label);
    });

    if (question.type === "multiple_choice") {
      lines.push(
        "\n_(Reply with the numbers or names of your choices, separated by comma. e.g. 1, 2)_"
      );
    } else {
      lines.push("\n_(Reply with the number or option name)_");
    }
  } else if (question.type === "number") {
    let constraintNote = "";
    if (question.constraints?.minValue !== undefined && question.constraints?.maxValue !== undefined) {
      constraintNote = ` (Between ${question.constraints.minValue} and ${question.constraints.maxValue})`;
    } else if (question.constraints?.minValue !== undefined) {
      constraintNote = ` (Minimum ${question.constraints.minValue})`;
    }
    lines.push(`\n_(Please reply with a number${constraintNote})_`);
  }

  return {
    text: lines.join("\n"),
    quickReplies: quickReplies.length > 0 ? quickReplies : undefined,
  };
}

export interface ParseAnswerResult {
  isValid: boolean;
  parsedValue?: unknown;
  displayValue?: string;
  errorMessage?: string;
}

/**
 * Common greetings that indicate conversation starts or conversational fillers, not real names.
 */
export const GREETING_WORDS = new Set([
  "hi",
  "hello",
  "hey",
  "hi there",
  "hello there",
  "hey there",
  "good morning",
  "good afternoon",
  "good evening",
  "good day",
  "greetings",
  "hola",
  "yo",
  "sup",
  "start",
  "namaste",
]);

/**
 * Common placeholder / junk strings entered instead of a real name.
 */
export const INVALID_NAME_WORDS = new Set([
  "test",
  "testing",
  "tester",
  "asdf",
  "qwerty",
  "n/a",
  "na",
  "none",
  "no",
  "yes",
  "null",
  "nil",
  "undefined",
  "user",
  "guest",
  "anonymous",
  "anon",
  "bot",
  "admin",
  "me",
  "myself",
  "nobody",
  "nothing",
  "idk",
  "dunno",
  "don't know",
  "dont know",
  "please",
  "ok",
  "okay",
  "sure",
  "thanks",
  "thank you",
  "bye",
  "goodbye",
]);

/**
 * Detects whether an inbound text message is a greeting initiation.
 * Tolerant of case and leading/trailing whitespace and punctuation.
 */
export function isGreetingMessage(text: string): boolean {
  if (!text || typeof text !== "string") return false;
  const clean = text
    .trim()
    .toLowerCase()
    .replace(/^[!.,?#@\s]+|[!.,?#@\s]+$/g, "")
    .trim();
  if (!clean) return false;
  if (GREETING_WORDS.has(clean)) return true;
  if (/^(hi|hello|hey)\s+(gym|bot|team|there|all|demo club|gymflow)$/i.test(clean)) {
    return true;
  }
  return false;
}

/**
 * Detects whether a question is asking for the customer's name.
 */
export function isNameQuestion(question: { key: string; text?: string }): boolean {
  const k = question.key.toLowerCase().trim();
  if (
    k === "customer_name" ||
    k === "name" ||
    k === "full_name" ||
    k === "first_name" ||
    k === "client_name"
  ) {
    return true;
  }
  const t = (question.text || "").toLowerCase();
  if (
    t.includes("your name") ||
    t.includes("what is your name") ||
    t.includes("what's your name") ||
    t.includes("full name")
  ) {
    return true;
  }
  return false;
}

export interface CustomerNameValidationResult {
  isValid: boolean;
  name?: string;
  errorMessage?: string;
}

/**
 * Validates and sanitizes a customer's name input.
 * Rejects greetings, generic placeholders, pure numbers/symbols, and repeated single characters.
 * Supports spaces, hyphens, apostrophes, and non-English Unicode characters.
 */
export function validateCustomerName(rawText: string): CustomerNameValidationResult {
  if (!rawText || typeof rawText !== "string") {
    return {
      isValid: false,
      errorMessage: "Please enter your name so we can personalize your experience.",
    };
  }

  let cleaned = rawText.trim();
  // Strip conversational prefixes e.g. "My name is Rahul", "I am Rahul", "I'm Rahul", "Call me Rahul"
  cleaned = cleaned
    .replace(/^(my\s+name\s+is|i\s+am|i'm|im|this\s+is|name\s+is|call\s+me)\s+/i, "")
    .trim();

  // Strip trailing punctuation like period or exclamation
  cleaned = cleaned.replace(/[!.]+$/, "").trim();

  const lower = cleaned.toLowerCase();

  if (cleaned.length < 2) {
    return {
      isValid: false,
      errorMessage: "Please enter your name so we can personalize your experience.",
    };
  }

  if (cleaned.length > 80) {
    return {
      isValid: false,
      errorMessage: "Name is too long. Please provide a shorter name.",
    };
  }

  if (GREETING_WORDS.has(lower) || INVALID_NAME_WORDS.has(lower) || isGreetingMessage(cleaned)) {
    return {
      isValid: false,
      errorMessage: "Please enter your name so we can personalize your experience.",
    };
  }

  // Must contain at least one Unicode letter
  if (!/\p{L}/u.test(cleaned)) {
    return {
      isValid: false,
      errorMessage: "Please enter your name so we can personalize your experience.",
    };
  }

  // Must only contain letters, spaces, hyphens, apostrophes, and periods
  if (!/^[\p{L}\p{M}\s.'-]+$/u.test(cleaned)) {
    return {
      isValid: false,
      errorMessage: "Please enter your name so we can personalize your experience.",
    };
  }

  // Reject single repeated character spam like "aaaa", "zzzz"
  const distinctChars = new Set(cleaned.replace(/[\s.'-]/g, "").toLowerCase());
  if (distinctChars.size === 1 && cleaned.length >= 3) {
    return {
      isValid: false,
      errorMessage: "Please enter your name so we can personalize your experience.",
    };
  }

  return {
    isValid: true,
    name: cleaned,
  };
}

/**
 * Parses and validates an inbound text string against the question definition.
 */
export function parseAndValidateAnswer(
  question: QuestionnaireQuestion,
  rawText: string
): ParseAnswerResult {
  const text = rawText.trim();

  if (question.isRequired && (!text || text === "")) {
    return {
      isValid: false,
      errorMessage: `"${question.text}" is required. Please provide an answer to continue.`,
    };
  }

  if (isNameQuestion(question)) {
    const nameVal = validateCustomerName(text);
    if (!nameVal.isValid) {
      return {
        isValid: false,
        errorMessage: nameVal.errorMessage || "Please enter your name so we can personalize your experience.",
      };
    }

    // Validate the sanitized name against the configured question's type and constraints
    const constraintVal = validateAnswerForQuestion(question, nameVal.name);
    if (!constraintVal.isValid) {
      return {
        isValid: false,
        errorMessage: constraintVal.error || "Please provide a valid name.",
      };
    }

    return {
      isValid: true,
      parsedValue: nameVal.name,
      displayValue: nameVal.name,
    };
  }

  if (question.type === "text") {
    const val = validateAnswerForQuestion(question, text);
    if (!val.isValid) {
      return { isValid: false, errorMessage: val.error };
    }
    return {
      isValid: true,
      parsedValue: text,
      displayValue: text,
    };
  }

  if (question.type === "number") {
    const num = Number(text);
    if (isNaN(num)) {
      return {
        isValid: false,
        errorMessage: `Please reply with a valid number for: "${question.text}".`,
      };
    }
    const val = validateAnswerForQuestion(question, num);
    if (!val.isValid) {
      return { isValid: false, errorMessage: val.error };
    }
    return {
      isValid: true,
      parsedValue: num,
      displayValue: String(num),
    };
  }

  if (question.type === "single_choice") {
    const options = question.options || [];
    const lowerText = text.toLowerCase();

    // 1. Check if user sent option number (1-indexed)
    const asNum = parseInt(text, 10);
    if (!isNaN(asNum) && asNum >= 1 && asNum <= options.length) {
      const match = options[asNum - 1];
      return {
        isValid: true,
        parsedValue: match.id,
        displayValue: match.label,
      };
    }

    // 2. Check exact option ID match
    const byId = options.find((o) => o.id.toLowerCase() === lowerText);
    if (byId) {
      return {
        isValid: true,
        parsedValue: byId.id,
        displayValue: byId.label,
      };
    }

    // 3. Check exact label match (case-insensitive)
    const byLabel = options.find((o) => o.label.toLowerCase() === lowerText);
    if (byLabel) {
      return {
        isValid: true,
        parsedValue: byLabel.id,
        displayValue: byLabel.label,
      };
    }

    // 4. Check if input starts with option label or option label starts with input
    const byPartial = options.find((o) =>
      o.label.toLowerCase().includes(lowerText) || lowerText.includes(o.label.toLowerCase())
    );
    if (byPartial) {
      return {
        isValid: true,
        parsedValue: byPartial.id,
        displayValue: byPartial.label,
      };
    }

    // No match: provide helpful error listing options
    const optionsList = options.map((o, idx) => `${idx + 1}. ${o.label}`).join("\n");
    return {
      isValid: false,
      errorMessage: `Sorry, I couldn't understand your response. Please reply with one of the following options:\n\n${optionsList}`,
    };
  }

  if (question.type === "multiple_choice") {
    const options = question.options || [];
    // Split by commas, semicolons, or multiple spaces
    const parts = text.split(/[,;\n]+/).map((p) => p.trim()).filter(Boolean);

    if (parts.length === 0) {
      if (question.isRequired) {
        return {
          isValid: false,
          errorMessage: `Please select at least one option for: "${question.text}".`,
        };
      }
      return { isValid: true, parsedValue: [], displayValue: "None" };
    }

    const selectedIds: string[] = [];
    const selectedLabels: string[] = [];

    for (const part of parts) {
      const lowerPart = part.toLowerCase();
      const asNum = parseInt(part, 10);

      let match =
        !isNaN(asNum) && asNum >= 1 && asNum <= options.length
          ? options[asNum - 1]
          : null;

      if (!match) {
        match = options.find((o) => o.id.toLowerCase() === lowerPart) || null;
      }
      if (!match) {
        match = options.find((o) => o.label.toLowerCase() === lowerPart) || null;
      }
      if (!match) {
        match =
          options.find((o) =>
            o.label.toLowerCase().includes(lowerPart) || lowerPart.includes(o.label.toLowerCase())
          ) || null;
      }

      if (!match) {
        const optionsList = options.map((o, idx) => `${idx + 1}. ${o.label}`).join("\n");
        return {
          isValid: false,
          errorMessage: `I didn't recognize "${part}". Please choose from:\n\n${optionsList}`,
        };
      }

      if (!selectedIds.includes(match.id)) {
        selectedIds.push(match.id);
        selectedLabels.push(match.label);
      }
    }

    const val = validateAnswerForQuestion(question, selectedIds);
    if (!val.isValid) {
      return { isValid: false, errorMessage: val.error };
    }

    return {
      isValid: true,
      parsedValue: selectedIds,
      displayValue: selectedLabels.join(", "),
    };
  }

  return { isValid: true, parsedValue: text, displayValue: text };
}
