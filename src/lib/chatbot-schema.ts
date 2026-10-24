// ============================================================================
// Types and Interfaces (Client & Server Safe - Zero Node/Prisma dependencies)
// ============================================================================

export type QuestionType = "text" | "number" | "single_choice" | "multiple_choice";

export interface QuestionOption {
  id: string; // Stable identifier, e.g. "weight_loss"
  label: string; // Display label, e.g. "Weight loss"
}

export interface QuestionValidationConstraints {
  minLength?: number;
  maxLength?: number;
  minValue?: number;
  maxValue?: number;
  minSelections?: number;
  maxSelections?: number;
}

export type ConditionalOperator = "equals" | "not_equals" | "in";

export interface ConditionalRule {
  dependsOnQuestionKey: string; // Must refer to an earlier question in order
  operator: ConditionalOperator;
  value: string | string[]; // Option ID or list of option IDs
}

export interface QuestionnaireQuestion {
  key: string; // Stable alphanumeric identifier
  text: string;
  helpText?: string;
  type: QuestionType;
  isRequired: boolean;
  isEnabled: boolean;
  order: number;
  options?: QuestionOption[];
  constraints?: QuestionValidationConstraints;
  conditionalRule?: ConditionalRule | null;
}

export interface ChatbotGeneralSettings {
  welcomeMessage: string;
  introDescription: string;
  privacyNotice: string;
  privacyPolicyUrl: string;
  trialOfferDescription: string;
}

export interface QuestionnaireConfig {
  settings: ChatbotGeneralSettings;
  questions: QuestionnaireQuestion[];
}

export interface SerializedQuestionnaireVersion {
  id: string;
  gymId: string;
  version: number;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  config: QuestionnaireConfig;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export const ESSENTIAL_QUESTION_KEYS = ["customer_name", "primary_goal"] as const;

// ============================================================================
// Initial Questionnaire Template
// ============================================================================

export function getInitialQuestionnaireConfig(gymName = "Apex Fitness"): QuestionnaireConfig {
  return {
    settings: {
      welcomeMessage: `Welcome to ${gymName}! I am your AI fitness concierge. I'll help you find the perfect membership plan and schedule your free pass.`,
      introDescription: "Please answer a few quick questions so our trainers can personalize your workout and membership recommendations.",
      privacyNotice: "We value your privacy. Your answers are securely handled according to our privacy policy and only used for your fitness assessment.",
      privacyPolicyUrl: "https://example.com/privacy",
      trialOfferDescription: "Includes a 1-day complimentary gym pass, body composition analysis, and a 1-on-1 trainer consultation.",
    },
    questions: [
      {
        key: "customer_name",
        text: "What is your full name?",
        helpText: "Please provide your first and last name.",
        type: "text",
        isRequired: true,
        isEnabled: true,
        order: 1,
        constraints: {
          minLength: 2,
          maxLength: 80,
        },
      },
      {
        key: "age",
        text: "How old are you?",
        helpText: "Must be at least 14 years old to train at our facility.",
        type: "number",
        isRequired: true,
        isEnabled: true,
        order: 2,
        constraints: {
          minValue: 14,
          maxValue: 100,
        },
      },
      {
        key: "gender",
        text: "What is your gender?",
        helpText: "Helps us recommend appropriate training groups and facilities.",
        type: "single_choice",
        isRequired: true,
        isEnabled: true,
        order: 3,
        options: [
          { id: "male", label: "Male" },
          { id: "female", label: "Female" },
          { id: "other", label: "Other" },
          { id: "prefer_not_to_say", label: "Prefer not to say" },
        ],
      },
      {
        key: "primary_goal",
        text: "What is your primary fitness goal?",
        helpText: "Select your #1 fitness priority for the upcoming months.",
        type: "single_choice",
        isRequired: true,
        isEnabled: true,
        order: 4,
        options: [
          { id: "weight_loss", label: "Weight loss" },
          { id: "build_muscle", label: "Build muscle" },
          { id: "improve_strength", label: "Improve strength" },
          { id: "general_fitness", label: "General fitness" },
          { id: "body_toning", label: "Body toning" },
          { id: "other", label: "Other" },
        ],
      },
      {
        key: "goal_followup",
        text: "Tell us a bit more about your target for this goal",
        helpText: "E.g., target weight loss (kg), target lifts, or upcoming athletic events.",
        type: "text",
        isRequired: false,
        isEnabled: true,
        order: 5,
        conditionalRule: {
          dependsOnQuestionKey: "primary_goal",
          operator: "in",
          value: ["weight_loss", "build_muscle", "improve_strength"],
        },
        constraints: {
          minLength: 3,
          maxLength: 200,
        },
      },
      {
        key: "membership_preference",
        text: "Which membership duration fits your lifestyle best?",
        helpText: "We offer flexible short-term and discounted long-term packages.",
        type: "single_choice",
        isRequired: true,
        isEnabled: true,
        order: 6,
        options: [
          { id: "monthly", label: "Monthly" },
          { id: "quarterly", label: "Quarterly (3 Months)" },
          { id: "half_yearly", label: "Half-Yearly (6 Months)" },
          { id: "annual", label: "Annual (12 Months - Best Value)" },
          { id: "personal_training", label: "Personal Training Package" },
          { id: "not_sure", label: "Not sure yet" },
        ],
      },
      {
        key: "budget",
        text: "What is your approximate monthly budget for fitness?",
        helpText: "Helps us match you with the best discounts and payment options.",
        type: "single_choice",
        isRequired: true,
        isEnabled: true,
        order: 7,
        options: [
          { id: "under_2000", label: "Under ₹2,000" },
          { id: "2000_to_4000", label: "₹2,000 – ₹4,000" },
          { id: "4000_to_7000", label: "₹4,000 – ₹7,000" },
          { id: "above_7000", label: "₹7,000+" },
          { id: "flexible", label: "Flexible / Value-driven" },
        ],
      },
      {
        key: "joining_timeline",
        text: "When are you planning to start workouts?",
        helpText: "Let us know so we can secure promotional rate locks for your intake.",
        type: "single_choice",
        isRequired: true,
        isEnabled: true,
        order: 8,
        options: [
          { id: "asap", label: "Immediately / Today" },
          { id: "within_week", label: "Within this week" },
          { id: "within_month", label: "Within a month" },
          { id: "just_exploring", label: "Just exploring options" },
        ],
      },
      {
        key: "trial_interest",
        text: "Would you like to book a complimentary 1-day trial workout?",
        helpText: "Zero commitment required. Experience our equipment and facilities first.",
        type: "single_choice",
        isRequired: true,
        isEnabled: true,
        order: 9,
        options: [
          { id: "yes", label: "Yes, I'd love a free trial pass!" },
          { id: "no", label: "No thanks, just looking at membership plans" },
        ],
      },
      {
        key: "trial_preferred_datetime",
        text: "What time slot works best for your free trial visit?",
        helpText: "We will reserve a fitness consultant to guide you during this window.",
        type: "single_choice",
        isRequired: false,
        isEnabled: true,
        order: 10,
        conditionalRule: {
          dependsOnQuestionKey: "trial_interest",
          operator: "equals",
          value: "yes",
        },
        options: [
          { id: "morning_slot", label: "Morning (6:00 AM – 10:00 AM)" },
          { id: "afternoon_slot", label: "Afternoon (11:00 AM – 4:00 PM)" },
          { id: "evening_slot", label: "Evening (5:00 PM – 9:00 PM)" },
          { id: "weekend", label: "Weekend special slot" },
        ],
      },
      {
        key: "preferred_contact_time",
        text: "When is the best time for our team to contact you on WhatsApp?",
        helpText: "Our staff will reach out to answer any questions or confirm bookings.",
        type: "single_choice",
        isRequired: true,
        isEnabled: true,
        order: 11,
        options: [
          { id: "morning", label: "Morning (9:00 AM – 12:00 PM)" },
          { id: "afternoon", label: "Afternoon (12:00 PM – 5:00 PM)" },
          { id: "evening", label: "Evening (5:00 PM – 8:00 PM)" },
          { id: "anytime", label: "Anytime / No preference" },
        ],
      },
    ],
  };
}

// ============================================================================
// Validation Helpers
// ============================================================================

export interface ValidationResult {
  isValid: boolean;
  errors: string[];
}

export function validatePrivacyPolicyUrl(url: string): { isValid: boolean; error?: string } {
  if (!url || url.trim() === "") {
    return { isValid: true };
  }
  const trimmed = url.trim();
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return { isValid: false, error: "Privacy Policy URL must use https:// or http:// protocol." };
    }
    return { isValid: true };
  } catch {
    return { isValid: false, error: "Privacy Policy URL is not a valid web URL." };
  }
}

/**
 * Validates a questionnaire configuration for publishing readiness or draft saving.
 */
export function validateQuestionnaireConfig(
  config: QuestionnaireConfig,
  isPublishing = false
): ValidationResult {
  const errors: string[] = [];

  if (!config) {
    return { isValid: false, errors: ["Questionnaire configuration is missing."] };
  }

  // 1. Validate General Settings
  if (!config.settings) {
    errors.push("General settings are missing.");
  } else {
    if (!config.settings.welcomeMessage || config.settings.welcomeMessage.trim().length === 0) {
      if (isPublishing) errors.push("Gym welcome message is required for publishing.");
    }
    if (config.settings.privacyPolicyUrl) {
      const urlCheck = validatePrivacyPolicyUrl(config.settings.privacyPolicyUrl);
      if (!urlCheck.isValid) {
        errors.push(urlCheck.error || "Invalid Privacy Policy URL.");
      }
    }
  }

  // 2. Validate Questions
  if (!Array.isArray(config.questions) || config.questions.length === 0) {
    errors.push("At least one question is required.");
    return { isValid: false, errors };
  }

  // Sort questions by order for index-based dependency verification
  const sortedQuestions = [...config.questions].sort((a, b) => a.order - b.order);
  const questionKeyMap = new Map<string, QuestionnaireQuestion>();
  const questionIndexMap = new Map<string, number>();

  sortedQuestions.forEach((q, idx) => {
    questionKeyMap.set(q.key, q);
    questionIndexMap.set(q.key, idx);
  });

  // Check for duplicate keys
  const seenKeys = new Set<string>();
  for (const q of sortedQuestions) {
    if (!q.key || q.key.trim() === "") {
      errors.push(`A question has an empty or missing identifier.`);
      continue;
    }
    const cleanKey = q.key.trim();
    if (!/^[a-z0-9_]+$/i.test(cleanKey)) {
      errors.push(`Question key "${cleanKey}" may only contain letters, numbers, and underscores.`);
    }
    if (seenKeys.has(cleanKey)) {
      errors.push(`Duplicate question key detected: "${cleanKey}". Keys must be unique.`);
    }
    seenKeys.add(cleanKey);

    if (!q.text || q.text.trim().length === 0) {
      errors.push(`Question "${cleanKey}" has empty text prompt.`);
    }

    // Type-specific validation
    if (q.type === "single_choice" || q.type === "multiple_choice") {
      if (!Array.isArray(q.options) || q.options.length === 0) {
        errors.push(`Choice question "${cleanKey}" must have at least one answer option.`);
      } else {
        const optionIds = new Set<string>();
        for (const opt of q.options) {
          if (!opt.id || opt.id.trim() === "") {
            errors.push(`Question "${cleanKey}" contains an option with an empty identifier.`);
          } else if (optionIds.has(opt.id)) {
            errors.push(`Question "${cleanKey}" has duplicate option identifier "${opt.id}".`);
          } else {
            optionIds.add(opt.id);
          }
          if (!opt.label || opt.label.trim() === "") {
            errors.push(`Question "${cleanKey}" has an option with an empty label.`);
          }
        }
      }
    } else if (q.type === "number") {
      if (
        q.constraints?.minValue !== undefined &&
        q.constraints?.maxValue !== undefined &&
        q.constraints.minValue > q.constraints.maxValue
      ) {
        errors.push(`Number question "${cleanKey}" has minimum value greater than maximum value.`);
      }
    } else if (q.type === "text") {
      if (
        q.constraints?.minLength !== undefined &&
        q.constraints?.maxLength !== undefined &&
        q.constraints.minLength > q.constraints.maxLength
      ) {
        errors.push(`Text question "${cleanKey}" has minLength greater than maxLength.`);
      }
    }

    // Conditional rule validation
    if (q.conditionalRule) {
      const rule = q.conditionalRule;
      const targetKey = rule.dependsOnQuestionKey;

      if (!targetKey) {
        errors.push(`Question "${cleanKey}" has a conditional rule without a target question.`);
      } else if (targetKey === cleanKey) {
        errors.push(`Question "${cleanKey}" cannot have a conditional rule referencing itself.`);
      } else if (!questionKeyMap.has(targetKey)) {
        errors.push(`Question "${cleanKey}" references non-existent question "${targetKey}".`);
      } else {
        const targetIdx = questionIndexMap.get(targetKey)!;
        const currentIdx = questionIndexMap.get(cleanKey)!;

        // Circular dependency & DAG guarantee: Target question must precede current question
        if (targetIdx >= currentIdx) {
          errors.push(
            `Question "${cleanKey}" depends on "${targetKey}", which does not precede it. Conditional rules can only depend on earlier questions to prevent circular dependencies.`
          );
        }

        const targetQ = questionKeyMap.get(targetKey)!;
        if (!targetQ.isEnabled) {
          errors.push(
            `Question "${cleanKey}" depends on disabled question "${targetKey}". Disabled questions cannot be used as condition triggers.`
          );
        }

        // Validate target question is a choice question
        if (targetQ.type !== "single_choice" && targetQ.type !== "multiple_choice") {
          errors.push(
            `Question "${cleanKey}" depends on "${targetKey}", but conditions can only be triggered by choice questions.`
          );
        } else {
          const availableOptionIds = new Set((targetQ.options || []).map((o) => o.id));
          const ruleValues = Array.isArray(rule.value) ? rule.value : [rule.value];
          for (const val of ruleValues) {
            if (!availableOptionIds.has(val)) {
              errors.push(
                `Question "${cleanKey}" conditional rule refers to unknown option "${val}" on question "${targetKey}".`
              );
            }
          }
        }
      }
    }
  }

  // 3. Essential Questions Check
  if (isPublishing) {
    for (const essentialKey of ESSENTIAL_QUESTION_KEYS) {
      const q = questionKeyMap.get(essentialKey);
      if (!q) {
        errors.push(`Essential question "${essentialKey}" is missing. It is required for lead capture.`);
      } else if (!q.isEnabled) {
        errors.push(`Essential question "${essentialKey}" is disabled. It must be enabled to publish.`);
      }
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}

// ============================================================================
// Simulation & In-Memory Preview Helpers
// ============================================================================

export interface EvaluationState {
  answers: Record<string, unknown>; // questionKey -> answer value
}

/**
 * Checks whether a question should be shown given the current in-memory preview answers.
 */
export function isQuestionVisibleInPreview(
  question: QuestionnaireQuestion,
  answers: Record<string, unknown>
): { isVisible: boolean; reason?: string } {
  if (!question.isEnabled) {
    return { isVisible: false, reason: "Question is disabled." };
  }

  if (!question.conditionalRule) {
    return { isVisible: true };
  }

  const { dependsOnQuestionKey, operator, value } = question.conditionalRule;
  const parentAnswer = answers[dependsOnQuestionKey];

  if (parentAnswer === undefined || parentAnswer === null || parentAnswer === "") {
    return {
      isVisible: false,
      reason: `Waiting for answer to upstream question "${dependsOnQuestionKey}".`,
    };
  }

  if (operator === "equals") {
    const match = String(parentAnswer) === String(value);
    return {
      isVisible: match,
      reason: match
        ? `Shown because "${dependsOnQuestionKey}" equals "${value}".`
        : `Hidden because "${dependsOnQuestionKey}" is not "${value}".`,
    };
  }

  if (operator === "not_equals") {
    const match = String(parentAnswer) !== String(value);
    return {
      isVisible: match,
      reason: match
        ? `Shown because "${dependsOnQuestionKey}" does not equal "${value}".`
        : `Hidden because "${dependsOnQuestionKey}" equals "${value}".`,
    };
  }

  if (operator === "in") {
    const allowed = Array.isArray(value) ? value : [value];
    const match = allowed.includes(String(parentAnswer));
    return {
      isVisible: match,
      reason: match
        ? `Shown because "${dependsOnQuestionKey}" matched one of [${allowed.join(", ")}].`
        : `Hidden because "${dependsOnQuestionKey}" did not match [${allowed.join(", ")}].`,
    };
  }

  return { isVisible: true };
}

/**
 * Validates a single answer during preview.
 */
export function validateAnswerForQuestion(
  question: QuestionnaireQuestion,
  answer: unknown
): { isValid: boolean; error?: string } {
  const isEmpty =
    answer === undefined ||
    answer === null ||
    (typeof answer === "string" && answer.trim() === "") ||
    (Array.isArray(answer) && answer.length === 0);

  if (question.isRequired && isEmpty) {
    return { isValid: false, error: "This question is required." };
  }

  if (isEmpty) {
    return { isValid: true };
  }

  if (question.type === "number") {
    const num = Number(answer);
    if (isNaN(num)) {
      return { isValid: false, error: "Please enter a valid numeric value." };
    }
    if (question.constraints?.minValue !== undefined && num < question.constraints.minValue) {
      return { isValid: false, error: `Value must be at least ${question.constraints.minValue}.` };
    }
    if (question.constraints?.maxValue !== undefined && num > question.constraints.maxValue) {
      return { isValid: false, error: `Value must not exceed ${question.constraints.maxValue}.` };
    }
  }

  if (question.type === "text") {
    const text = String(answer).trim();
    if (question.constraints?.minLength !== undefined && text.length < question.constraints.minLength) {
      return {
        isValid: false,
        error: `Must contain at least ${question.constraints.minLength} characters.`,
      };
    }
    if (question.constraints?.maxLength !== undefined && text.length > question.constraints.maxLength) {
      return {
        isValid: false,
        error: `Must not exceed ${question.constraints.maxLength} characters.`,
      };
    }
  }

  if (question.type === "single_choice") {
    const validIds = (question.options || []).map((o) => o.id);
    if (!validIds.includes(String(answer))) {
      return { isValid: false, error: "Selected option is not valid." };
    }
  }

  if (question.type === "multiple_choice") {
    if (!Array.isArray(answer)) {
      return { isValid: false, error: "Invalid selection." };
    }
    const validIds = new Set((question.options || []).map((o) => o.id));
    for (const item of answer) {
      if (!validIds.has(String(item))) {
        return { isValid: false, error: `Option "${item}" is not valid.` };
      }
    }
    if (
      question.constraints?.minSelections !== undefined &&
      answer.length < question.constraints.minSelections
    ) {
      return {
        isValid: false,
        error: `Please select at least ${question.constraints.minSelections} option(s).`,
      };
    }
    if (
      question.constraints?.maxSelections !== undefined &&
      answer.length > question.constraints.maxSelections
    ) {
      return {
        isValid: false,
        error: `Please select no more than ${question.constraints.maxSelections} option(s).`,
      };
    }
  }

  return { isValid: true };
}
