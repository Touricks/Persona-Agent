import type { AnswerMode, CreateWorkspaceRequest, OrientationAssumptions } from "@persona-agent/contracts";

export interface OrientationInfluenceInput {
  orientation: OrientationAssumptions;
  answerMode: AnswerMode;
  hasReviewedEvidence: boolean;
}

export interface OrientationInfluence {
  state: "inactive" | "blocked_by_missing_evidence" | "context_only";
  canShapeTone: boolean;
  canChangeAnswerMode: false;
}

export function normalizeOrientationAssumptions(input: Partial<CreateWorkspaceRequest>): OrientationAssumptions {
  return {
    selfOrientation: nonEmpty(input.selfOrientation),
    targetOrientation: nonEmpty(input.targetOrientation),
    orientationNotes: nonEmpty(input.orientationNotes),
    assumptionLabel: "user_provided_assumption",
    evidenceOverrideAllowed: false
  };
}

export function hasOrientationAssumption(orientation: OrientationAssumptions): boolean {
  return Boolean(orientation.selfOrientation || orientation.targetOrientation || orientation.orientationNotes);
}

export function resolveOrientationInfluence(input: OrientationInfluenceInput): OrientationInfluence {
  if (!hasOrientationAssumption(input.orientation)) {
    return {
      state: "inactive",
      canShapeTone: false,
      canChangeAnswerMode: false
    };
  }

  if (!input.hasReviewedEvidence || input.answerMode === "no_answer") {
    return {
      state: "blocked_by_missing_evidence",
      canShapeTone: false,
      canChangeAnswerMode: false
    };
  }

  return {
    state: "context_only",
    canShapeTone: true,
    canChangeAnswerMode: false
  };
}

export function buildOrientationAssumptionNotice(orientation: OrientationAssumptions): string {
  if (!hasOrientationAssumption(orientation)) {
    return "No orientation assumption is active.";
  }
  return "Orientation is a user-provided assumption. It can shape tone only when reviewed evidence already supports the answer.";
}

function nonEmpty(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}
