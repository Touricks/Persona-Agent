export function cx(...values: Array<string | false | null | undefined>) {
  return values.filter(Boolean).join(" ");
}

export function statusText(value: string): string {
  return value.replaceAll("_", " ");
}

export * from "./correction/CorrectionGuidanceManager.js";
export * from "./correction/DislikeFeedbackDialog.js";
export * from "./correction/MemoryDocumentViewer.js";
export * from "./correction/MemoryEntrySourceTable.js";
export * from "./evidence/EvidenceDrawer.js";
export * from "./evidence/EvidenceGapAudit.js";
export * from "./evidence/AttitudeCardAuditTable.js";
export * from "./evidence/AttitudeCardEditDialog.js";
export * from "./evidence/AnswerCitationPanel.js";
export * from "./evidence/EvidenceSpanInspector.js";
export * from "./evidence/LearnedPatternSummary.js";
export * from "./evidence/TransferAnswerPanel.js";
export * from "./workflow/WorkflowShell.js";
export * from "./workflow/WorkflowStates.js";
export * from "./workflow/OrientationFields.js";
export * from "./workflow/SpeakerBindingForm.js";
export * from "./workflow/TransferQuestionForm.js";
export * from "./workflow/UploadTimelineReview.js";
