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
  SerializedQuestionnaireVersion,
} from "@/lib/chatbot-schema";
import {
  validateQuestionnaireConfig,
  validateAnswerForQuestion,
  isQuestionVisibleInPreview,
} from "@/lib/chatbot-schema";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  applyEditedQuestion,
  createBlankQuestionDraft,
  duplicateQuestionInList,
  isEssentialQuestionKey,
  reorderQuestionsList,
} from "./_components/question-editor-helpers";
import { GeneralSettingsPanel } from "./_components/GeneralSettingsPanel";
import { QuestionListPanel } from "./_components/QuestionListPanel";
import { FlowPreviewPanel } from "./_components/FlowPreviewPanel";
import { PublishingHistoryPanel } from "./_components/PublishingHistoryPanel";
import { QuestionEditorModal } from "./_components/QuestionEditorModal";
import { VersionInspectorModal } from "./_components/VersionInspectorModal";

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
  const [activeTab, setActiveTab] = useState<TabType>("questions");
  const [isPending, startTransition] = useTransition();

  const [draftVersion, setDraftVersion] = useState<SerializedQuestionnaireVersion>(initialDraft);
  const [publishedVersion, setPublishedVersion] = useState<SerializedQuestionnaireVersion | null>(
    initialPublished
  );
  const [allVersions, setAllVersions] = useState<SerializedQuestionnaireVersion[]>(initialVersions);

  const [workingConfig, setWorkingConfig] = useState<QuestionnaireConfig>(initialDraft.config);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
    errors?: string[];
  } | null>(null);

  const hasUnsavedDraftEdits =
    JSON.stringify(workingConfig) !== JSON.stringify(draftVersion.config);

  const isDraftDifferentFromPublished = publishedVersion
    ? JSON.stringify(workingConfig) !== JSON.stringify(publishedVersion.config)
    : true;

  const validationResult = validateQuestionnaireConfig(workingConfig, false);
  const publishValidation = validateQuestionnaireConfig(workingConfig, true);

  const [editingQuestion, setEditingQuestion] = useState<{
    index: number | null;
    question: QuestionnaireQuestion;
  } | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  const [inspectingVersion, setInspectingVersion] = useState<SerializedQuestionnaireVersion | null>(
    null
  );

  const [previewAnswers, setPreviewAnswers] = useState<Record<string, unknown>>({});
  const [previewStepIndex, setPreviewStepIndex] = useState<number>(0);
  const [previewStepError, setPreviewStepError] = useState<string | null>(null);
  const [previewViewMode, setPreviewViewMode] = useState<"step" | "all">("step");

  const previewSortedQuestions = [...workingConfig.questions]
    .filter((q) => q.isEnabled)
    .sort((a, b) => a.order - b.order);

  const previewVisibleQuestions = previewSortedQuestions.filter(
    (q) => isQuestionVisibleInPreview(q, previewAnswers).isVisible
  );

  const currentPreviewQuestion = previewVisibleQuestions[previewStepIndex] || null;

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
      const saveRes = await saveDraftAction(workingConfig);
      if (!saveRes.success) {
        setFeedback({
          type: "error",
          message: saveRes.error || "Failed to save latest changes before publishing.",
          errors: saveRes.validationErrors,
        });
        return;
      }

      const pubRes: ChatbotSetupActionResult = await publishQuestionnaireAction();
      if (pubRes.success && pubRes.published && pubRes.draft) {
        setPublishedVersion(pubRes.published);
        setDraftVersion(pubRes.draft);
        setWorkingConfig(pubRes.draft.config);
        setAllVersions((prev) => [
          pubRes.published!,
          ...prev.filter((v) => v.id !== pubRes.published!.id),
        ]);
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

  const moveQuestion = (index: number, direction: "up" | "down") => {
    const updated = reorderQuestionsList(workingConfig.questions, index, direction);
    if (updated) setWorkingConfig({ ...workingConfig, questions: updated });
  };

  const toggleQuestionEnabled = (index: number) => {
    const q = workingConfig.questions[index];
    if (isEssentialQuestionKey(q.key) && q.isEnabled) {
      alert(`Question "${q.key}" is essential for customer lead capture and cannot be disabled.`);
      return;
    }

    const newQuestions = [...workingConfig.questions];
    newQuestions[index] = { ...q, isEnabled: !q.isEnabled };
    setWorkingConfig({ ...workingConfig, questions: newQuestions });
  };

  const duplicateQuestion = (index: number) => {
    setWorkingConfig({
      ...workingConfig,
      questions: duplicateQuestionInList(workingConfig.questions, index),
    });
  };

  const deleteQuestion = (index: number) => {
    const q = workingConfig.questions[index];
    if (isEssentialQuestionKey(q.key)) {
      alert(`Question "${q.key}" is essential for customer lead capture and cannot be deleted.`);
      return;
    }

    const dependents = workingConfig.questions.filter(
      (other) => other.conditionalRule?.dependsOnQuestionKey === q.key
    );
    if (dependents.length > 0) {
      const dependentKeys = dependents.map((d) => d.key).join(", ");
      alert(
        `Cannot delete question "${q.key}" because other questions depend on it: ${dependentKeys}. Remove their conditional rules first.`
      );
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

  const openNewQuestionModal = () => {
    setModalError(null);
    setEditingQuestion({
      index: null,
      question: createBlankQuestionDraft(workingConfig.questions.length + 1),
    });
  };

  const openEditQuestionModal = (index: number) => {
    setModalError(null);
    const q = workingConfig.questions[index];
    setEditingQuestion({
      index,
      question: JSON.parse(JSON.stringify(q)),
    });
  };

  const handleSaveModalQuestion = () => {
    if (!editingQuestion) return;
    const outcome = applyEditedQuestion(
      workingConfig.questions,
      editingQuestion.index,
      editingQuestion.question
    );
    if (!outcome.ok) {
      setModalError(outcome.error);
      return;
    }

    setWorkingConfig({ ...workingConfig, questions: outcome.questions });
    setEditingQuestion(null);
    setModalError(null);
  };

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
      <div className="flex flex-col gap-4 border-b border-zinc-200 pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-zinc-950" />
              <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 font-mono">
                {gymName} · {gymSlug} · Questionnaire Engine
              </p>
              {publishedVersion && (
                <Badge
                  variant="outline"
                  className="text-[10px] font-mono px-1.5 py-0 border-zinc-200"
                >
                  Live: v{publishedVersion.version}
                </Badge>
              )}
            </div>
            <h1 className="mt-1 text-xl font-bold tracking-tight text-zinc-950">Chatbot Setup</h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasUnsavedDraftEdits && (
            <Badge
              variant="outline"
              className="text-[10px] font-mono text-zinc-600 border-zinc-300"
            >
              Unsaved edits
            </Badge>
          )}

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => handleSaveDraft()}
            disabled={isPending || !hasUnsavedDraftEdits}
            className="h-8 text-xs border-zinc-200"
          >
            {isPending ? "Saving..." : "Save Draft"}
          </Button>

          <Button
            type="button"
            size="sm"
            onClick={handlePublish}
            disabled={isPending || !publishValidation.isValid}
            className="h-8 text-xs bg-zinc-950 text-white hover:bg-zinc-800"
          >
            {isPending ? "Publishing..." : "Publish Flow"}
          </Button>

          <Button asChild variant="outline" size="sm" className="h-8 text-xs border-zinc-200">
            <Link href="/preview">WhatsApp Preview →</Link>
          </Button>
        </div>
      </div>

      {feedback && (
        <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-xs text-zinc-900">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-zinc-950" />
              <span className="font-medium">{feedback.message}</span>
            </div>
            <button onClick={() => setFeedback(null)} className="text-zinc-400 hover:text-zinc-950">
              ✕
            </button>
          </div>
          {feedback.errors && feedback.errors.length > 0 && (
            <ul className="mt-2 list-disc list-inside space-y-0.5 text-[11px] text-zinc-600">
              {feedback.errors.map((err, i) => (
                <li key={i}>{err}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1.5 border-b border-zinc-200 pb-3">
        {[
          { key: "general", label: "General Settings" },
          { key: "questions", label: `Questions (${workingConfig.questions.length})` },
          { key: "preview", label: "Interactive Preview" },
          { key: "publishing", label: `Publishing & History (${allVersions.length})` },
        ].map((tab) => (
          <Button
            key={tab.key}
            type="button"
            variant={activeTab === tab.key ? "default" : "outline"}
            size="sm"
            onClick={() => setActiveTab(tab.key as TabType)}
            className={`h-8 text-xs ${
              activeTab === tab.key
                ? "bg-zinc-950 text-white"
                : "border-zinc-200 text-zinc-600 hover:text-zinc-950 hover:bg-zinc-100"
            }`}
          >
            {tab.label}
          </Button>
        ))}
      </div>

      {activeTab === "general" && (
        <GeneralSettingsPanel
          settings={workingConfig.settings}
          isPending={isPending}
          onChange={(nextSettings) =>
            setWorkingConfig({ ...workingConfig, settings: nextSettings })
          }
          onSaveDraft={() => handleSaveDraft()}
        />
      )}

      {activeTab === "questions" && (
        <QuestionListPanel
          questions={workingConfig.questions}
          validationErrors={validationResult.errors}
          isValid={validationResult.isValid}
          onAddNew={openNewQuestionModal}
          onMove={moveQuestion}
          onEdit={openEditQuestionModal}
          onDuplicate={duplicateQuestion}
          onToggleEnabled={toggleQuestionEnabled}
          onDelete={deleteQuestion}
        />
      )}

      {activeTab === "preview" && (
        <FlowPreviewPanel
          questions={workingConfig.questions}
          previewVisibleQuestions={previewVisibleQuestions}
          currentPreviewQuestion={currentPreviewQuestion}
          previewAnswers={previewAnswers}
          previewStepIndex={previewStepIndex}
          previewStepError={previewStepError}
          previewViewMode={previewViewMode}
          onChangeViewMode={setPreviewViewMode}
          onReset={resetPreviewSimulation}
          onUpdateAnswer={(key, value) => setPreviewAnswers({ ...previewAnswers, [key]: value })}
          onSetStepError={setPreviewStepError}
          onPrev={handlePreviewPrev}
          onNext={handlePreviewNext}
        />
      )}

      {activeTab === "publishing" && (
        <PublishingHistoryPanel
          publishedVersion={publishedVersion}
          draftVersion={draftVersion}
          allVersions={allVersions}
          hasUnsavedDraftEdits={hasUnsavedDraftEdits}
          isDraftDifferentFromPublished={isDraftDifferentFromPublished}
          publishValidation={publishValidation}
          isPending={isPending}
          onPublish={handlePublish}
          onResetDraft={handleResetDraft}
          onInspectVersion={setInspectingVersion}
        />
      )}

      {editingQuestion && (
        <QuestionEditorModal
          editingQuestion={editingQuestion}
          allQuestions={workingConfig.questions}
          modalError={modalError}
          onChangeQuestion={(nextQuestion) =>
            setEditingQuestion({ ...editingQuestion, question: nextQuestion })
          }
          onClose={() => setEditingQuestion(null)}
          onSave={handleSaveModalQuestion}
        />
      )}

      {inspectingVersion && (
        <VersionInspectorModal
          version={inspectingVersion}
          onClose={() => setInspectingVersion(null)}
        />
      )}
    </div>
  );
}
