"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import {
  saveDraftAction,
  publishQuestionnaireAction,
  resetDraftToPublishedAction,
  type ChatbotSetupActionResult,
} from "./actions";
import type {
  QuestionnaireConfig,
  QuestionnaireQuestion,
  QuestionType,
  SerializedQuestionnaireVersion,
} from "@/lib/chatbot-schema";
import {
  validateQuestionnaireConfig,
  validateAnswerForQuestion,
  isQuestionVisibleInPreview,
  ESSENTIAL_QUESTION_KEYS,
} from "@/lib/chatbot-schema";

interface ChatbotSetupManagerProps {
  gymName: string;
  gymSlug: string;
  initialDraft: SerializedQuestionnaireVersion;
  initialPublished: SerializedQuestionnaireVersion | null;
  initialVersions: SerializedQuestionnaireVersion[];
}

type TabType = "general" | "questions" | "preview" | "publishing";

export function ChatbotSetupManager({
  gymName,
  gymSlug,
  initialDraft,
  initialPublished,
  initialVersions,
}: ChatbotSetupManagerProps) {
  // Navigation & State
  const [activeTab, setActiveTab] = useState<TabType>("questions");
  const [isPending, startTransition] = useTransition();

  // Version Data
  const [draftVersion, setDraftVersion] = useState<SerializedQuestionnaireVersion>(initialDraft);
  const [publishedVersion, setPublishedVersion] = useState<SerializedQuestionnaireVersion | null>(
    initialPublished
  );
  const [allVersions, setAllVersions] = useState<SerializedQuestionnaireVersion[]>(initialVersions);

  // Draft working copy in state
  const [workingConfig, setWorkingConfig] = useState<QuestionnaireConfig>(initialDraft.config);

  // Status banners & feedback
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
    errors?: string[];
  } | null>(null);

  // Track if current working config has changes compared to saved draft
  const hasUnsavedDraftEdits =
    JSON.stringify(workingConfig) !== JSON.stringify(draftVersion.config);

  // Track if draft differs from published
  const isDraftDifferentFromPublished = publishedVersion
    ? JSON.stringify(workingConfig) !== JSON.stringify(publishedVersion.config)
    : true;

  // Validation state of current working config
  const validationResult = validateQuestionnaireConfig(workingConfig, false);
  const publishValidation = validateQuestionnaireConfig(workingConfig, true);

  // --------------------------------------------------------------------------
  // Question Editor Modal State
  // --------------------------------------------------------------------------
  const [editingQuestion, setEditingQuestion] = useState<{
    index: number | null; // null if creating new
    question: QuestionnaireQuestion;
  } | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  // --------------------------------------------------------------------------
  // Version Snapshot Inspector Modal State
  // --------------------------------------------------------------------------
  const [inspectingVersion, setInspectingVersion] =
    useState<SerializedQuestionnaireVersion | null>(null);

  // --------------------------------------------------------------------------
  // In-Memory Preview State (0 DB writes)
  // --------------------------------------------------------------------------
  const [previewAnswers, setPreviewAnswers] = useState<Record<string, unknown>>({});
  const [previewStepIndex, setPreviewStepIndex] = useState<number>(0);
  const [previewStepError, setPreviewStepError] = useState<string | null>(null);
  const [previewViewMode, setPreviewViewMode] = useState<"step" | "all">("step");

  // Filter visible questions in preview
  const previewSortedQuestions = [...workingConfig.questions]
    .filter((q) => q.isEnabled)
    .sort((a, b) => a.order - b.order);

  const previewVisibleQuestions = previewSortedQuestions.filter((q) => {
    return isQuestionVisibleInPreview(q, previewAnswers).isVisible;
  });

  const currentPreviewQuestion = previewVisibleQuestions[previewStepIndex] || null;

  // --------------------------------------------------------------------------
  // Actions & Handlers
  // --------------------------------------------------------------------------

  const handleSaveDraft = (overrideConfig?: QuestionnaireConfig) => {
    const configToSave = overrideConfig || workingConfig;
    setFeedback(null);

    startTransition(async () => {
      const res: ChatbotSetupActionResult = await saveDraftAction(configToSave);
      if (res.success && res.draft) {
        setDraftVersion(res.draft);
        setWorkingConfig(res.draft.config);
        setFeedback({
          type: "success",
          message: res.message || "Draft configuration saved.",
        });
      } else {
        setFeedback({
          type: "error",
          message: res.error || "Failed to save draft.",
          errors: res.validationErrors,
        });
      }
    });
  };

  const handlePublish = () => {
    if (!publishValidation.isValid) {
      setFeedback({
        type: "error",
        message: "Cannot publish: please resolve all validation errors first.",
        errors: publishValidation.errors,
      });
      return;
    }

    setFeedback(null);

    startTransition(async () => {
      // First ensure the latest workingConfig is saved
      const saveRes = await saveDraftAction(workingConfig);
      if (!saveRes.success) {
        setFeedback({
          type: "error",
          message: saveRes.error || "Failed to save latest changes before publishing.",
          errors: saveRes.validationErrors,
        });
        return;
      }

      // Execute publish
      const pubRes: ChatbotSetupActionResult = await publishQuestionnaireAction();
      if (pubRes.success && pubRes.published && pubRes.draft) {
        setPublishedVersion(pubRes.published);
        setDraftVersion(pubRes.draft);
        setWorkingConfig(pubRes.draft.config);
        setAllVersions((prev) => [pubRes.published!, ...prev.filter((v) => v.id !== pubRes.published!.id)]);
        setFeedback({
          type: "success",
          message: pubRes.message || "Questionnaire version published successfully!",
        });
      } else {
        setFeedback({
          type: "error",
          message: pubRes.error || "Failed to publish questionnaire version.",
          errors: pubRes.validationErrors,
        });
      }
    });
  };

  const handleResetDraft = () => {
    if (!publishedVersion) return;

    setFeedback(null);
    startTransition(async () => {
      const res = await resetDraftToPublishedAction();
      if (res.success && res.draft) {
        setDraftVersion(res.draft);
        setWorkingConfig(res.draft.config);
        setFeedback({
          type: "success",
          message: res.message || "Draft reset to match published version.",
        });
      } else {
        setFeedback({
          type: "error",
          message: res.error || "Failed to reset draft.",
        });
      }
    });
  };

  // Reordering questions
  const moveQuestion = (index: number, direction: "up" | "down") => {
    const targetIndex = direction === "up" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= workingConfig.questions.length) return;

    const newQuestions = [...workingConfig.questions];
    const [moved] = newQuestions.splice(index, 1);
    newQuestions.splice(targetIndex, 0, moved);

    // Reassign order indices
    const updated = newQuestions.map((q, idx) => ({ ...q, order: idx + 1 }));
    const newConfig = { ...workingConfig, questions: updated };
    setWorkingConfig(newConfig);
  };

  // Toggle enable/disable
  const toggleQuestionEnabled = (index: number) => {
    const q = workingConfig.questions[index];
    if (ESSENTIAL_QUESTION_KEYS.includes(q.key as (typeof ESSENTIAL_QUESTION_KEYS)[number]) && q.isEnabled) {
      alert(`Question "${q.key}" is essential for customer lead capture and cannot be disabled.`);
      return;
    }

    const newQuestions = [...workingConfig.questions];
    newQuestions[index] = { ...q, isEnabled: !q.isEnabled };
    setWorkingConfig({ ...workingConfig, questions: newQuestions });
  };

  // Duplicate question
  const duplicateQuestion = (index: number) => {
    const original = workingConfig.questions[index];
    const newKey = `${original.key}_copy_${Date.now().toString().slice(-4)}`;
    const duplicated: QuestionnaireQuestion = {
      ...original,
      key: newKey,
      text: `${original.text} (Copy)`,
      order: workingConfig.questions.length + 1,
      conditionalRule: null, // clear conditional rule for safety
    };

    const newConfig = {
      ...workingConfig,
      questions: [...workingConfig.questions, duplicated],
    };
    setWorkingConfig(newConfig);
  };

  // Delete question
  const deleteQuestion = (index: number) => {
    const q = workingConfig.questions[index];
    if (ESSENTIAL_QUESTION_KEYS.includes(q.key as (typeof ESSENTIAL_QUESTION_KEYS)[number])) {
      alert(`Question "${q.key}" is essential for customer lead capture and cannot be deleted.`);
      return;
    }

    // Check if other questions depend on this question
    const dependents = workingConfig.questions.filter(
      (other) => other.conditionalRule?.dependsOnQuestionKey === q.key
    );
    if (dependents.length > 0) {
      const dependentKeys = dependents.map((d) => d.key).join(", ");
      alert(`Cannot delete question "${q.key}" because other questions depend on it: ${dependentKeys}. Remove their conditional rules first.`);
      return;
    }

    if (!confirm(`Are you sure you want to delete question "${q.text}"?`)) {
      return;
    }

    const newQuestions = workingConfig.questions
      .filter((_, idx) => idx !== index)
      .map((item, idx) => ({ ...item, order: idx + 1 }));

    setWorkingConfig({ ...workingConfig, questions: newQuestions });
  };

  // Open modal for new question
  const openNewQuestionModal = () => {
    setModalError(null);
    setEditingQuestion({
      index: null,
      question: {
        key: `custom_${Date.now().toString().slice(-4)}`,
        text: "",
        helpText: "",
        type: "text",
        isRequired: false,
        isEnabled: true,
        order: workingConfig.questions.length + 1,
        options: [
          { id: "option_1", label: "Option 1" },
          { id: "option_2", label: "Option 2" },
        ],
        constraints: {},
        conditionalRule: null,
      },
    });
  };

  // Open modal for editing question
  const openEditQuestionModal = (index: number) => {
    setModalError(null);
    const q = workingConfig.questions[index];
    setEditingQuestion({
      index,
      question: JSON.parse(JSON.stringify(q)), // deep clone
    });
  };

  // Save question from modal
  const handleSaveModalQuestion = () => {
    if (!editingQuestion) return;
    const { index, question } = editingQuestion;

    // Validate key
    const cleanKey = question.key.trim().toLowerCase();
    if (!cleanKey || !/^[a-z0-9_]+$/.test(cleanKey)) {
      setModalError("Question ID must contain only lowercase letters, numbers, and underscores.");
      return;
    }

    // Check key collision if new or changed
    const keyExists = workingConfig.questions.some(
      (q, idx) => q.key === cleanKey && (index === null || idx !== index)
    );
    if (keyExists) {
      setModalError(`A question with ID "${cleanKey}" already exists.`);
      return;
    }

    if (!question.text.trim()) {
      setModalError("Question prompt text is required.");
      return;
    }

    if (question.type === "single_choice" || question.type === "multiple_choice") {
      if (!question.options || question.options.length === 0) {
        setModalError("Choice questions must have at least one option.");
        return;
      }
      for (const opt of question.options) {
        if (!opt.id.trim() || !opt.label.trim()) {
          setModalError("All answer options must have a valid identifier and display label.");
          return;
        }
      }
    }

    // Constraints validation
    if (question.type === "number") {
      if (
        question.constraints?.minValue !== undefined &&
        question.constraints?.maxValue !== undefined &&
        question.constraints.minValue > question.constraints.maxValue
      ) {
        setModalError("Minimum value cannot be greater than Maximum value.");
        return;
      }
    }

    const updatedQ = {
      ...question,
      key: cleanKey,
      text: question.text.trim(),
    };

    let updatedQuestions: QuestionnaireQuestion[];
    if (index === null) {
      updatedQuestions = [...workingConfig.questions, updatedQ];
    } else {
      updatedQuestions = [...workingConfig.questions];
      updatedQuestions[index] = updatedQ;
    }

    // Reorder indices
    updatedQuestions = updatedQuestions.map((q, idx) => ({ ...q, order: idx + 1 }));

    setWorkingConfig({ ...workingConfig, questions: updatedQuestions });
    setEditingQuestion(null);
    setModalError(null);
  };

  // --------------------------------------------------------------------------
  // Preview Stepper Controls
  // --------------------------------------------------------------------------
  const handlePreviewNext = () => {
    if (!currentPreviewQuestion) return;
    const currentAnswer = previewAnswers[currentPreviewQuestion.key];
    const val = validateAnswerForQuestion(currentPreviewQuestion, currentAnswer);

    if (!val.isValid) {
      setPreviewStepError(val.error || "Please provide a valid answer.");
      return;
    }

    setPreviewStepError(null);
    if (previewStepIndex < previewVisibleQuestions.length - 1) {
      setPreviewStepIndex((prev) => prev + 1);
    }
  };

  const handlePreviewPrev = () => {
    setPreviewStepError(null);
    if (previewStepIndex > 0) {
      setPreviewStepIndex((prev) => prev - 1);
    }
  };

  const resetPreviewSimulation = () => {
    setPreviewAnswers({});
    setPreviewStepIndex(0);
    setPreviewStepError(null);
  };

  return (
    <div className="space-y-6">
      {/* Top Header & Gym Info */}
      <div className="flex flex-col gap-4 border-b border-zinc-200 pb-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="flex h-11 w-11 items-center justify-center rounded-2xl bg-zinc-950 text-white shadow-xs transition hover:bg-zinc-800"
            title="Return to Dashboard"
          >
            <span className="text-sm font-bold">GF</span>
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-zinc-500">
                GymFlow · {gymName} ({gymSlug})
              </p>
              {publishedVersion && (
                <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-800 border border-emerald-200">
                  Live: v{publishedVersion.version}
                </span>
              )}
            </div>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-zinc-950">
              Chatbot Setup &amp; Questionnaire
            </h1>
          </div>
        </div>

        {/* Global Save / Publish Quick Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {hasUnsavedDraftEdits && (
            <span className="inline-flex items-center rounded-md bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 border border-amber-200">
              Unsaved draft changes
            </span>
          )}

          <button
            type="button"
            onClick={() => handleSaveDraft()}
            disabled={isPending || !hasUnsavedDraftEdits}
            className="rounded-xl border border-zinc-300 bg-white px-4 py-2 text-xs font-medium text-zinc-800 shadow-xs transition hover:bg-zinc-50 disabled:opacity-50"
          >
            {isPending ? "Saving..." : "Save Draft"}
          </button>

          <button
            type="button"
            onClick={handlePublish}
            disabled={isPending || !publishValidation.isValid}
            className="rounded-xl bg-zinc-950 px-4 py-2 text-xs font-medium text-white shadow-xs transition hover:bg-zinc-800 disabled:opacity-50"
          >
            {isPending ? "Publishing..." : "Publish to WhatsApp"}
          </button>

          <Link
            href="/simulator"
            className="rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 shadow-xs transition hover:bg-emerald-100"
          >
            Launch Simulator →
          </Link>

          <Link
            href="/"
            className="rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-700 shadow-xs transition hover:bg-zinc-100 hover:text-zinc-950"
          >
            ← Back
          </Link>
        </div>
      </div>

      {/* Global Feedback Banner */}
      {feedback && (
        <div
          className={`rounded-2xl border p-4 text-sm ${
            feedback.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-red-200 bg-red-50 text-red-900"
          }`}
        >
          <div className="flex items-center justify-between">
            <div className="font-medium">{feedback.message}</div>
            <button
              onClick={() => setFeedback(null)}
              className="text-xs opacity-60 hover:opacity-100"
            >
              Dismiss
            </button>
          </div>
          {feedback.errors && feedback.errors.length > 0 && (
            <ul className="mt-2 list-disc list-inside space-y-1 text-xs">
              {feedback.errors.map((err, i) => (
                <li key={i}>{err}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Main Tab Navigation */}
      <div className="flex flex-wrap items-center gap-2 border-b border-zinc-200 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab("general")}
          className={`rounded-xl px-4 py-2 text-xs font-medium transition ${
            activeTab === "general"
              ? "bg-zinc-950 text-white"
              : "border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100"
          }`}
        >
          1. General Settings
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("questions")}
          className={`rounded-xl px-4 py-2 text-xs font-medium transition ${
            activeTab === "questions"
              ? "bg-zinc-950 text-white"
              : "border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100"
          }`}
        >
          2. Questionnaire Editor ({workingConfig.questions.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("preview")}
          className={`rounded-xl px-4 py-2 text-xs font-medium transition ${
            activeTab === "preview"
              ? "bg-zinc-950 text-white"
              : "border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100"
          }`}
        >
          3. Interactive Preview
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("publishing")}
          className={`rounded-xl px-4 py-2 text-xs font-medium transition ${
            activeTab === "publishing"
              ? "bg-zinc-950 text-white"
              : "border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100"
          }`}
        >
          4. Publishing &amp; History ({allVersions.length})
        </button>
      </div>

      {/* =====================================================================
          TAB 1: GENERAL SETTINGS
          ===================================================================== */}
      {activeTab === "general" && (
        <section aria-label="General Settings" className="space-y-6">
          <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs">
            <h2 className="text-base font-semibold text-zinc-900">
              WhatsApp Welcome &amp; Privacy Configuration
            </h2>
            <p className="mt-1 text-xs text-zinc-500">
              These messages are sent to new prospects when they first message your gym on WhatsApp.
            </p>

            <div className="mt-6 space-y-5">
              {/* Welcome Message */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-700">
                  Gym Welcome Message <span className="text-red-500">*</span>
                </label>
                <p className="mt-0.5 text-xs text-zinc-500">
                  First reply sent automatically when an inbound greeting arrives.
                </p>
                <textarea
                  rows={3}
                  value={workingConfig.settings.welcomeMessage}
                  onChange={(e) =>
                    setWorkingConfig({
                      ...workingConfig,
                      settings: {
                        ...workingConfig.settings,
                        welcomeMessage: e.target.value,
                      },
                    })
                  }
                  className="mt-2 w-full rounded-xl border border-zinc-300 p-3 text-sm text-zinc-900 focus:border-zinc-950 focus:ring-1 focus:ring-zinc-950"
                  placeholder="Welcome to Apex Fitness!..."
                />
              </div>

              {/* Introductory Description */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-700">
                  Introductory Questionnaire Prompt
                </label>
                <p className="mt-0.5 text-xs text-zinc-500">
                  Explains the purpose of the questionnaire before starting questions.
                </p>
                <textarea
                  rows={2}
                  value={workingConfig.settings.introDescription}
                  onChange={(e) =>
                    setWorkingConfig({
                      ...workingConfig,
                      settings: {
                        ...workingConfig.settings,
                        introDescription: e.target.value,
                      },
                    })
                  }
                  className="mt-2 w-full rounded-xl border border-zinc-300 p-3 text-sm text-zinc-900 focus:border-zinc-950 focus:ring-1 focus:ring-zinc-950"
                />
              </div>

              {/* Privacy Notice */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-700">
                  Privacy Notice Text
                </label>
                <p className="mt-0.5 text-xs text-zinc-500">
                  Notice presented to customer explaining how their information is handled.
                </p>
                <textarea
                  rows={2}
                  value={workingConfig.settings.privacyNotice}
                  onChange={(e) =>
                    setWorkingConfig({
                      ...workingConfig,
                      settings: {
                        ...workingConfig.settings,
                        privacyNotice: e.target.value,
                      },
                    })
                  }
                  className="mt-2 w-full rounded-xl border border-zinc-300 p-3 text-sm text-zinc-900 focus:border-zinc-950 focus:ring-1 focus:ring-zinc-950"
                />
              </div>

              {/* Privacy Policy URL */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-700">
                  Privacy Policy URL
                </label>
                <p className="mt-0.5 text-xs text-zinc-500">
                  Must begin with https:// or http://. Configured privacy notices do not substitute legal compliance.
                </p>
                <input
                  type="url"
                  value={workingConfig.settings.privacyPolicyUrl}
                  onChange={(e) =>
                    setWorkingConfig({
                      ...workingConfig,
                      settings: {
                        ...workingConfig.settings,
                        privacyPolicyUrl: e.target.value,
                      },
                    })
                  }
                  className="mt-2 w-full rounded-xl border border-zinc-300 p-2.5 text-sm text-zinc-900 focus:border-zinc-950 focus:ring-1 focus:ring-zinc-950"
                  placeholder="https://example.com/privacy"
                />
              </div>

              {/* Trial Offer Description */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-700">
                  Trial Offer Description
                </label>
                <p className="mt-0.5 text-xs text-zinc-500">
                  Details the free trial pass terms when offering trial bookings.
                </p>
                <textarea
                  rows={2}
                  value={workingConfig.settings.trialOfferDescription}
                  onChange={(e) =>
                    setWorkingConfig({
                      ...workingConfig,
                      settings: {
                        ...workingConfig.settings,
                        trialOfferDescription: e.target.value,
                      },
                    })
                  }
                  className="mt-2 w-full rounded-xl border border-zinc-300 p-3 text-sm text-zinc-900 focus:border-zinc-950 focus:ring-1 focus:ring-zinc-950"
                />
              </div>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => handleSaveDraft()}
                  disabled={isPending}
                  className="rounded-xl bg-zinc-950 px-5 py-2.5 text-xs font-medium text-white shadow-xs transition hover:bg-zinc-800 disabled:opacity-50"
                >
                  {isPending ? "Saving..." : "Save General Settings to Draft"}
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* =====================================================================
          TAB 2: QUESTIONNAIRE EDITOR
          ===================================================================== */}
      {activeTab === "questions" && (
        <section aria-label="Questionnaire Editor" className="space-y-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-semibold text-zinc-900">
                Questionnaire Flow &amp; Rules
              </h2>
              <p className="mt-0.5 text-xs text-zinc-500">
                Questions are asked sequentially. Conditional follow-ups appear dynamically based on user choices.
              </p>
            </div>
            <button
              type="button"
              onClick={openNewQuestionModal}
              className="rounded-xl bg-zinc-950 px-4 py-2 text-xs font-medium text-white shadow-xs transition hover:bg-zinc-800"
            >
              + Add New Question
            </button>
          </div>

          {/* Validation Warnings for Draft */}
          {!validationResult.isValid && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
              <p className="font-semibold">Draft Structure Issues:</p>
              <ul className="mt-1 list-disc list-inside space-y-0.5">
                {validationResult.errors.map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Question List */}
          <div className="space-y-3">
            {workingConfig.questions.map((q, idx) => {
              const isEssential = ESSENTIAL_QUESTION_KEYS.includes(q.key as (typeof ESSENTIAL_QUESTION_KEYS)[number]);
              const parentQuestion = q.conditionalRule
                ? workingConfig.questions.find((x) => x.key === q.conditionalRule?.dependsOnQuestionKey)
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
                      {/* Top Badges */}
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
                          <span className="inline-flex items-center rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-medium text-rose-700">
                            Disabled
                          </span>
                        )}
                        {isEssential && (
                          <span className="inline-flex items-center rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-medium text-blue-700 border border-blue-200">
                            Essential Journey Field
                          </span>
                        )}
                      </div>

                      {/* Question Text */}
                      <p className="text-sm font-semibold text-zinc-900">{q.text}</p>
                      {q.helpText && (
                        <p className="text-xs text-zinc-500">{q.helpText}</p>
                      )}

                      {/* Options summary */}
                      {(q.type === "single_choice" || q.type === "multiple_choice") && q.options && (
                        <div className="mt-2 flex flex-wrap gap-1.5 pt-1">
                          {q.options.map((opt) => (
                            <span
                              key={opt.id}
                              className="rounded-lg border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-[11px] text-zinc-600"
                            >
                              {opt.label}
                            </span>
                          ))}
                        </div>
                      )}

                      {/* Conditional Rule Summary */}
                      {q.conditionalRule && (
                        <div className="mt-2 rounded-xl border border-violet-200 bg-violet-50/70 p-2.5 text-xs text-violet-900">
                          <span className="font-semibold">Conditional Follow-up:</span>{" "}
                          Triggers only when{" "}
                          <span className="font-mono font-medium">
                            {q.conditionalRule.dependsOnQuestionKey}
                          </span>{" "}
                          {q.conditionalRule.operator === "equals" && "is"}
                          {q.conditionalRule.operator === "not_equals" && "is not"}
                          {q.conditionalRule.operator === "in" && "is one of"}{" "}
                          <span className="font-semibold">
                            {Array.isArray(q.conditionalRule.value)
                              ? q.conditionalRule.value.join(", ")
                              : q.conditionalRule.value}
                          </span>
                          {!parentQuestion && (
                            <span className="ml-2 font-bold text-red-600">
                              (Warning: parent question not found)
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Action Buttons */}
                    <div className="flex flex-wrap items-center gap-1.5 self-start">
                      {/* Move Up */}
                      <button
                        type="button"
                        onClick={() => moveQuestion(idx, "up")}
                        disabled={idx === 0}
                        title="Move Up"
                        className="rounded-lg border border-zinc-200 p-1.5 text-xs text-zinc-600 hover:bg-zinc-100 disabled:opacity-30"
                      >
                        ▲
                      </button>
                      {/* Move Down */}
                      <button
                        type="button"
                        onClick={() => moveQuestion(idx, "down")}
                        disabled={idx === workingConfig.questions.length - 1}
                        title="Move Down"
                        className="rounded-lg border border-zinc-200 p-1.5 text-xs text-zinc-600 hover:bg-zinc-100 disabled:opacity-30"
                      >
                        ▼
                      </button>
                      {/* Edit */}
                      <button
                        type="button"
                        onClick={() => openEditQuestionModal(idx)}
                        className="rounded-lg border border-zinc-200 px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-100"
                      >
                        Edit
                      </button>
                      {/* Duplicate */}
                      <button
                        type="button"
                        onClick={() => duplicateQuestion(idx)}
                        className="rounded-lg border border-zinc-200 px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-100"
                      >
                        Duplicate
                      </button>
                      {/* Enable/Disable */}
                      <button
                        type="button"
                        onClick={() => toggleQuestionEnabled(idx)}
                        disabled={isEssential && q.isEnabled}
                        className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${
                          q.isEnabled
                            ? "border-zinc-200 text-zinc-700 hover:bg-zinc-100"
                            : "border-emerald-300 text-emerald-800 bg-emerald-50 hover:bg-emerald-100"
                        }`}
                      >
                        {q.isEnabled ? "Disable" : "Enable"}
                      </button>
                      {/* Delete */}
                      <button
                        type="button"
                        onClick={() => deleteQuestion(idx)}
                        disabled={isEssential}
                        title={isEssential ? "Essential journey questions cannot be deleted" : "Delete question"}
                        className="rounded-lg border border-red-200 px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-30"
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
              onClick={openNewQuestionModal}
              className="w-full rounded-2xl border-2 border-dashed border-zinc-300 py-3 text-xs font-medium text-zinc-600 transition hover:border-zinc-400 hover:bg-zinc-50"
            >
              + Add Another Question
            </button>
          </div>
        </section>
      )}

      {/* =====================================================================
          TAB 3: INTERACTIVE PREVIEW (0 DB writes)
          ===================================================================== */}
      {activeTab === "preview" && (
        <section aria-label="Interactive Preview" className="space-y-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold text-zinc-900">
                  Questionnaire Preview Simulator
                </h2>
                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                  In-Memory Only (0 DB Writes)
                </span>
              </div>
              <p className="mt-0.5 text-xs text-zinc-500">
                Walk through the questions as a lead would experience them. Test validations and conditional branches.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <div className="flex rounded-xl border border-zinc-200 bg-white p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setPreviewViewMode("step")}
                  className={`rounded-lg px-3 py-1 font-medium ${
                    previewViewMode === "step" ? "bg-zinc-950 text-white" : "text-zinc-600"
                  }`}
                >
                  Step Simulator
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewViewMode("all")}
                  className={`rounded-lg px-3 py-1 font-medium ${
                    previewViewMode === "all" ? "bg-zinc-950 text-white" : "text-zinc-600"
                  }`}
                >
                  All Questions Audit
                </button>
              </div>

              <button
                type="button"
                onClick={resetPreviewSimulation}
                className="rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100"
              >
                Reset Simulator
              </button>
            </div>
          </div>

          {/* Stepper View */}
          {previewViewMode === "step" && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              {/* Active Question Simulator Card */}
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

                    {/* Explanatory Branch Reason */}
                    {currentPreviewQuestion.conditionalRule && (
                      <div className="rounded-xl bg-violet-50 p-3 text-xs text-violet-900 border border-violet-100">
                        <span className="font-semibold">Conditional Branch:</span>{" "}
                        {
                          isQuestionVisibleInPreview(currentPreviewQuestion, previewAnswers)
                            .reason
                        }
                      </div>
                    )}

                    {/* Question Prompt */}
                    <div>
                      <h3 className="text-lg font-semibold text-zinc-950">
                        {currentPreviewQuestion.text}
                        {currentPreviewQuestion.isRequired && (
                          <span className="ml-1 text-red-500">*</span>
                        )}
                      </h3>
                      {currentPreviewQuestion.helpText && (
                        <p className="mt-1 text-xs text-zinc-500">
                          {currentPreviewQuestion.helpText}
                        </p>
                      )}
                    </div>

                    {/* Answer Inputs Based on Type */}
                    <div className="pt-2">
                      {/* Text Question */}
                      {currentPreviewQuestion.type === "text" && (
                        <input
                          type="text"
                          value={typeof previewAnswers[currentPreviewQuestion.key] === "string" ? (previewAnswers[currentPreviewQuestion.key] as string) : ""}
                          onChange={(e) => {
                            setPreviewAnswers({
                              ...previewAnswers,
                              [currentPreviewQuestion.key]: e.target.value,
                            });
                            setPreviewStepError(null);
                          }}
                          placeholder="Type your answer here..."
                          className="w-full rounded-xl border border-zinc-300 p-3 text-sm text-zinc-900 focus:border-zinc-950 focus:ring-1 focus:ring-zinc-950"
                        />
                      )}

                      {/* Number Question */}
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
                            setPreviewAnswers({
                              ...previewAnswers,
                              [currentPreviewQuestion.key]: e.target.value,
                            });
                            setPreviewStepError(null);
                          }}
                          placeholder="Enter a number..."
                          className="w-full rounded-xl border border-zinc-300 p-3 text-sm text-zinc-900 focus:border-zinc-950 focus:ring-1 focus:ring-zinc-950"
                        />
                      )}

                      {/* Single Choice Question */}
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
                                    setPreviewAnswers({
                                      ...previewAnswers,
                                      [currentPreviewQuestion.key]: opt.id,
                                    });
                                    setPreviewStepError(null);
                                  }}
                                  className="h-4 w-4 text-zinc-950"
                                />
                                <span className="text-sm">{opt.label}</span>
                              </label>
                            );
                          })}
                        </div>
                      )}

                      {/* Multiple Choice Question */}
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
                                    let nextList: string[];
                                    if (e.target.checked) {
                                      nextList = [...selectedList, opt.id];
                                    } else {
                                      nextList = selectedList.filter((x) => x !== opt.id);
                                    }
                                    setPreviewAnswers({
                                      ...previewAnswers,
                                      [currentPreviewQuestion.key]: nextList,
                                    });
                                    setPreviewStepError(null);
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

                    {/* Step Error display */}
                    {previewStepError && (
                      <p className="text-xs font-semibold text-red-600">{previewStepError}</p>
                    )}

                    {/* Stepper Navigation Buttons */}
                    <div className="flex items-center justify-between border-t border-zinc-100 pt-4">
                      <button
                        type="button"
                        onClick={handlePreviewPrev}
                        disabled={previewStepIndex === 0}
                        className="rounded-xl border border-zinc-200 px-4 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-30"
                      >
                        ← Previous
                      </button>

                      {previewStepIndex < previewVisibleQuestions.length - 1 ? (
                        <button
                          type="button"
                          onClick={handlePreviewNext}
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
                              setPreviewStepError(val.error || "Please answer required question.");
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

              {/* Answers Ledger & Branch State */}
              <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs space-y-4">
                <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                  Session Answers (In-Memory)
                </h4>
                {Object.keys(previewAnswers).length === 0 ? (
                  <p className="text-xs italic text-zinc-400">No answers recorded yet in simulator.</p>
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

          {/* All Questions Audit View */}
          {previewViewMode === "all" && (
            <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs space-y-4">
              <h3 className="text-sm font-semibold text-zinc-900">
                Evaluation Matrix for Current Answers
              </h3>
              <div className="space-y-3">
                {workingConfig.questions.map((q) => {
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
      )}

      {/* =====================================================================
          TAB 4: PUBLISHING & VERSION HISTORY
          ===================================================================== */}
      {activeTab === "publishing" && (
        <section aria-label="Publishing and Version History" className="space-y-6">
          {/* Active Publishing Card */}
          <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs space-y-5">
            <div>
              <h2 className="text-base font-semibold text-zinc-900">
                Questionnaire Lifecycle &amp; Publishing
              </h2>
              <p className="mt-0.5 text-xs text-zinc-500">
                GymFlow enforces immutable versions. When you publish, the current configuration is frozen, and an immutable snapshot is recorded.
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

            {/* Publication Pre-flight Check */}
            <div className="rounded-xl border p-4 text-xs space-y-2">
              <p className="font-semibold text-zinc-900">Publication Pre-Flight Verification:</p>
              {publishValidation.isValid ? (
                <div className="flex items-center gap-2 text-emerald-800 font-medium">
                  <span className="text-emerald-600">✓</span> All questions, choices, essential fields, and conditional rules verified. Ready to publish!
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

            {/* Publish & Revert Actions */}
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={handlePublish}
                disabled={isPending || !publishValidation.isValid}
                className="rounded-xl bg-zinc-950 px-5 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-zinc-800 disabled:opacity-50"
              >
                {isPending ? "Publishing Transaction..." : "Publish Version Now"}
              </button>

              {publishedVersion && isDraftDifferentFromPublished && (
                <button
                  type="button"
                  onClick={handleResetDraft}
                  disabled={isPending}
                  className="rounded-xl border border-zinc-300 bg-white px-4 py-2.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-50"
                >
                  Discard Draft &amp; Revert to Published v{publishedVersion.version}
                </button>
              )}
            </div>
          </div>

          {/* Historical Versions Table */}
          <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs space-y-4">
            <h3 className="text-sm font-semibold text-zinc-900">
              Immutable Version History &amp; Audit Trail
            </h3>
            <p className="text-xs text-zinc-500">
              Previous published versions remain permanently immutable. Existing enquiry sessions are linked to the specific version they started with.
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
                          className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${
                            v.status === "PUBLISHED"
                              ? "bg-emerald-100 text-emerald-800 font-bold"
                              : v.status === "DRAFT"
                              ? "bg-amber-100 text-amber-800 font-medium"
                              : "bg-zinc-100 text-zinc-600"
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
                          onClick={() => setInspectingVersion(v)}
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
      )}

      {/* =====================================================================
          QUESTION EDITOR MODAL (Add / Edit Question)
          ===================================================================== */}
      {editingQuestion && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/40 p-4 backdrop-blur-xs">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl space-y-5">
            <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
              <h3 className="text-base font-semibold text-zinc-950">
                {editingQuestion.index === null ? "Add New Question" : "Edit Question"}
              </h3>
              <button
                type="button"
                onClick={() => setEditingQuestion(null)}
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
              {/* Question Identifier (Key) */}
              <div>
                <label className="block font-semibold text-zinc-800">
                  Question ID / Key <span className="text-red-500">*</span>
                </label>
                <p className="mt-0.5 text-zinc-500">
                  Stable alphanumeric identifier (e.g., customer_name, fitness_goal).
                </p>
                <input
                  type="text"
                  value={editingQuestion.question.key}
                  disabled={
                    editingQuestion.index !== null &&
                    ESSENTIAL_QUESTION_KEYS.includes(editingQuestion.question.key as (typeof ESSENTIAL_QUESTION_KEYS)[number])
                  }
                  onChange={(e) =>
                    setEditingQuestion({
                      ...editingQuestion,
                      question: {
                        ...editingQuestion.question,
                        key: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""),
                      },
                    })
                  }
                  className="mt-1 w-full rounded-xl border border-zinc-300 p-2.5 font-mono text-zinc-900 disabled:bg-zinc-100"
                />
              </div>

              {/* Question Prompt */}
              <div>
                <label className="block font-semibold text-zinc-800">
                  Question Text <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={editingQuestion.question.text}
                  onChange={(e) =>
                    setEditingQuestion({
                      ...editingQuestion,
                      question: { ...editingQuestion.question, text: e.target.value },
                    })
                  }
                  className="mt-1 w-full rounded-xl border border-zinc-300 p-2.5 text-zinc-900"
                  placeholder="e.g., What is your primary fitness goal?"
                />
              </div>

              {/* Help Text */}
              <div>
                <label className="block font-semibold text-zinc-800">Help / Subtitle Text</label>
                <input
                  type="text"
                  value={editingQuestion.question.helpText || ""}
                  onChange={(e) =>
                    setEditingQuestion({
                      ...editingQuestion,
                      question: { ...editingQuestion.question, helpText: e.target.value },
                    })
                  }
                  className="mt-1 w-full rounded-xl border border-zinc-300 p-2.5 text-zinc-900"
                  placeholder="Optional guidance for user"
                />
              </div>

              {/* Question Type */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block font-semibold text-zinc-800">Question Type</label>
                  <select
                    value={editingQuestion.question.type}
                    onChange={(e) => {
                      const newType = e.target.value as QuestionType;
                      setEditingQuestion({
                        ...editingQuestion,
                        question: {
                          ...editingQuestion.question,
                          type: newType,
                          options:
                            newType === "single_choice" || newType === "multiple_choice"
                              ? editingQuestion.question.options || [
                                  { id: "option_1", label: "Option 1" },
                                ]
                              : undefined,
                        },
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

                {/* Flags: Required & Enabled */}
                <div className="flex items-center gap-6 pt-5">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingQuestion.question.isRequired}
                      onChange={(e) =>
                        setEditingQuestion({
                          ...editingQuestion,
                          question: {
                            ...editingQuestion.question,
                            isRequired: e.target.checked,
                          },
                        })
                      }
                      className="h-4 w-4 text-zinc-950"
                    />
                    <span className="font-medium text-zinc-800">Required Question</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingQuestion.question.isEnabled}
                      onChange={(e) =>
                        setEditingQuestion({
                          ...editingQuestion,
                          question: {
                            ...editingQuestion.question,
                            isEnabled: e.target.checked,
                          },
                        })
                      }
                      className="h-4 w-4 text-zinc-950"
                    />
                    <span className="font-medium text-zinc-800">Enabled</span>
                  </label>
                </div>
              </div>

              {/* Options Builder for Choice Questions */}
              {(editingQuestion.question.type === "single_choice" ||
                editingQuestion.question.type === "multiple_choice") && (
                <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="font-semibold text-zinc-900">
                      Answer Options ({editingQuestion.question.options?.length || 0})
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const currentOpts = editingQuestion.question.options || [];
                        const nextNum = currentOpts.length + 1;
                        setEditingQuestion({
                          ...editingQuestion,
                          question: {
                            ...editingQuestion.question,
                            options: [
                              ...currentOpts,
                              { id: `opt_${nextNum}`, label: `Option ${nextNum}` },
                            ],
                          },
                        });
                      }}
                      className="text-xs font-semibold text-zinc-900 hover:underline"
                    >
                      + Add Option
                    </button>
                  </div>

                  <div className="space-y-2">
                    {(editingQuestion.question.options || []).map((opt, optIdx) => (
                      <div key={optIdx} className="flex items-center gap-2">
                        <input
                          type="text"
                          value={opt.id}
                          placeholder="ID (e.g. monthly)"
                          onChange={(e) => {
                            const newOpts = [...(editingQuestion.question.options || [])];
                            newOpts[optIdx] = {
                              ...opt,
                              id: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""),
                            };
                            setEditingQuestion({
                              ...editingQuestion,
                              question: { ...editingQuestion.question, options: newOpts },
                            });
                          }}
                          className="w-1/3 rounded-lg border border-zinc-300 p-2 font-mono text-zinc-900 bg-white"
                        />
                        <input
                          type="text"
                          value={opt.label}
                          placeholder="Display Label (e.g. Monthly)"
                          onChange={(e) => {
                            const newOpts = [...(editingQuestion.question.options || [])];
                            newOpts[optIdx] = { ...opt, label: e.target.value };
                            setEditingQuestion({
                              ...editingQuestion,
                              question: { ...editingQuestion.question, options: newOpts },
                            });
                          }}
                          className="flex-1 rounded-lg border border-zinc-300 p-2 text-zinc-900 bg-white"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const newOpts = (editingQuestion.question.options || []).filter(
                              (_, i) => i !== optIdx
                            );
                            setEditingQuestion({
                              ...editingQuestion,
                              question: { ...editingQuestion.question, options: newOpts },
                            });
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

              {/* Number Bounds Builder */}
              {editingQuestion.question.type === "number" && (
                <div className="grid grid-cols-2 gap-4 rounded-xl border border-zinc-200 bg-zinc-50 p-4">
                  <div>
                    <label className="font-semibold text-zinc-800">Minimum Value</label>
                    <input
                      type="number"
                      value={editingQuestion.question.constraints?.minValue ?? ""}
                      onChange={(e) => {
                        const val = e.target.value === "" ? undefined : Number(e.target.value);
                        setEditingQuestion({
                          ...editingQuestion,
                          question: {
                            ...editingQuestion.question,
                            constraints: {
                              ...editingQuestion.question.constraints,
                              minValue: val,
                            },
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
                      value={editingQuestion.question.constraints?.maxValue ?? ""}
                      onChange={(e) => {
                        const val = e.target.value === "" ? undefined : Number(e.target.value);
                        setEditingQuestion({
                          ...editingQuestion,
                          question: {
                            ...editingQuestion.question,
                            constraints: {
                              ...editingQuestion.question.constraints,
                              maxValue: val,
                            },
                          },
                        });
                      }}
                      className="mt-1 w-full rounded-lg border border-zinc-300 p-2 text-zinc-900 bg-white"
                    />
                  </div>
                </div>
              )}

              {/* Conditional Follow-up Rule Builder */}
              <div className="rounded-xl border border-violet-200 bg-violet-50/50 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-violet-950">
                    Conditional Display Rule
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(editingQuestion.question.conditionalRule)}
                      onChange={(e) => {
                        if (e.target.checked) {
                          // Find first available preceding choice question
                          const preceding = workingConfig.questions.filter((q, idx) => {
                            const currentIdx =
                              editingQuestion.index !== null
                                ? editingQuestion.index
                                : workingConfig.questions.length;
                            return (
                              idx < currentIdx &&
                              (q.type === "single_choice" || q.type === "multiple_choice") &&
                              q.isEnabled
                            );
                          });

                          if (preceding.length === 0) {
                            alert(
                              "No earlier choice questions are available to trigger this condition."
                            );
                            return;
                          }

                          const firstParent = preceding[0];
                          const defaultVal = firstParent.options?.[0]?.id || "";

                          setEditingQuestion({
                            ...editingQuestion,
                            question: {
                              ...editingQuestion.question,
                              conditionalRule: {
                                dependsOnQuestionKey: firstParent.key,
                                operator: "equals",
                                value: defaultVal,
                              },
                            },
                          });
                        } else {
                          setEditingQuestion({
                            ...editingQuestion,
                            question: {
                              ...editingQuestion.question,
                              conditionalRule: null,
                            },
                          });
                        }
                      }}
                      className="h-4 w-4 text-violet-900"
                    />
                    <span className="font-medium text-violet-900">Enable Condition</span>
                  </label>
                </div>

                {editingQuestion.question.conditionalRule && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 pt-2">
                    {/* Depends On Earlier Question */}
                    <div>
                      <label className="text-zinc-700 font-semibold">Depends On Question</label>
                      <select
                        value={editingQuestion.question.conditionalRule.dependsOnQuestionKey}
                        onChange={(e) => {
                          const targetKey = e.target.value;
                          const targetQ = workingConfig.questions.find((x) => x.key === targetKey);
                          const firstOpt = targetQ?.options?.[0]?.id || "";
                          setEditingQuestion({
                            ...editingQuestion,
                            question: {
                              ...editingQuestion.question,
                              conditionalRule: {
                                ...editingQuestion.question.conditionalRule!,
                                dependsOnQuestionKey: targetKey,
                                value: firstOpt,
                              },
                            },
                          });
                        }}
                        className="mt-1 w-full rounded-lg border border-zinc-300 p-2 text-zinc-900 bg-white"
                      >
                        {workingConfig.questions
                          .filter((q, idx) => {
                            const currentIdx =
                              editingQuestion.index !== null
                                ? editingQuestion.index
                                : workingConfig.questions.length;
                            return (
                              idx < currentIdx &&
                              (q.type === "single_choice" || q.type === "multiple_choice") &&
                              q.isEnabled
                            );
                          })
                          .map((q) => (
                            <option key={q.key} value={q.key}>
                              {q.order}. {q.key} ({q.text.slice(0, 30)}...)
                            </option>
                          ))}
                      </select>
                    </div>

                    {/* Operator */}
                    <div>
                      <label className="text-zinc-700 font-semibold">Operator</label>
                      <select
                        value={editingQuestion.question.conditionalRule.operator}
                        onChange={(e) => {
                          const op = e.target.value as "equals" | "not_equals" | "in";
                          setEditingQuestion({
                            ...editingQuestion,
                            question: {
                              ...editingQuestion.question,
                              conditionalRule: {
                                ...editingQuestion.question.conditionalRule!,
                                operator: op,
                              },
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

                    {/* Trigger Value */}
                    <div>
                      <label className="text-zinc-700 font-semibold">Trigger Option</label>
                      {(() => {
                        const parentQ = workingConfig.questions.find(
                          (x) =>
                            x.key ===
                            editingQuestion.question.conditionalRule?.dependsOnQuestionKey
                        );
                        const options = parentQ?.options || [];

                        return (
                          <select
                            value={
                              Array.isArray(editingQuestion.question.conditionalRule.value)
                                ? editingQuestion.question.conditionalRule.value[0]
                                : editingQuestion.question.conditionalRule.value
                            }
                            onChange={(e) => {
                              setEditingQuestion({
                                ...editingQuestion,
                                question: {
                                  ...editingQuestion.question,
                                  conditionalRule: {
                                    ...editingQuestion.question.conditionalRule!,
                                    value: e.target.value,
                                  },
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
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-end gap-3 border-t border-zinc-100 pt-3">
              <button
                type="button"
                onClick={() => setEditingQuestion(null)}
                className="rounded-xl border border-zinc-300 px-4 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-100"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveModalQuestion}
                className="rounded-xl bg-zinc-950 px-5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-zinc-800"
              >
                Apply to Questionnaire
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          VERSION SNAPSHOT INSPECTOR MODAL
          ===================================================================== */}
      {inspectingVersion && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/40 p-4 backdrop-blur-xs">
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
              <div>
                <h3 className="text-base font-semibold text-zinc-950">
                  Version {inspectingVersion.version} Snapshot
                </h3>
                <p className="text-xs text-zinc-500">
                  Status: {inspectingVersion.status} · Recorded at:{" "}
                  {inspectingVersion.publishedAt
                    ? new Date(inspectingVersion.publishedAt).toLocaleString()
                    : new Date(inspectingVersion.createdAt).toLocaleString()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectingVersion(null)}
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
                    {inspectingVersion.config.settings.welcomeMessage}
                  </p>
                  <p>
                    <span className="font-medium">Intro:</span>{" "}
                    {inspectingVersion.config.settings.introDescription}
                  </p>
                  <p>
                    <span className="font-medium">Privacy URL:</span>{" "}
                    {inspectingVersion.config.settings.privacyPolicyUrl || "—"}
                  </p>
                </div>
              </div>

              <div className="rounded-xl bg-zinc-50 p-4 border border-zinc-200">
                <p className="font-semibold text-zinc-900">
                  Questions Snapshot ({inspectingVersion.config.questions.length} questions):
                </p>
                <div className="mt-2 divide-y divide-zinc-200 max-h-72 overflow-y-auto pr-1">
                  {inspectingVersion.config.questions.map((q, idx) => (
                    <div key={q.key} className="py-2">
                      <div className="flex items-center gap-2">
                        <span className="font-bold">{idx + 1}.</span>
                        <span className="font-mono font-semibold">{q.key}</span>
                        <span className="rounded bg-zinc-200 px-1.5 py-0.5 text-[10px]">
                          {q.type}
                        </span>
                        {q.isRequired && (
                          <span className="text-[10px] text-zinc-600 font-semibold">
                            (Required)
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-zinc-800">{q.text}</p>
                      {q.conditionalRule && (
                        <p className="text-[11px] text-violet-700 mt-0.5">
                          ↳ Condition: depends on {q.conditionalRule.dependsOnQuestionKey}{" "}
                          ({q.conditionalRule.operator}: {String(q.conditionalRule.value)})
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
                onClick={() => setInspectingVersion(null)}
                className="rounded-xl bg-zinc-950 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800"
              >
                Close Inspector
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
