import { createHash } from "node:crypto";

import type {
  CanonicalInputMessage,
  CanonicalTimelineMessage,
  PersonEntity,
  SpeakerPersonBinding
} from "@persona-agent/contracts";
import { personEntitySchema, speakerPersonBindingSchema } from "@persona-agent/contracts";

export interface DeriveSuggestedSpeakerBindingsInput {
  workspaceId: string;
  sourceDocumentId: string;
  timeline: CanonicalTimelineMessage[];
}

export interface ConfirmSpeakerBindingInput {
  workspaceId: string;
  sourceDocumentId: string;
  sourceSpeakerLabel: string;
  action: "bind_existing" | "create_new" | "unknown" | "ignore";
  personId?: string;
  displayName?: string;
  confirmedAt: string;
}

export interface ConfirmedSpeakerBinding {
  binding: SpeakerPersonBinding;
  person?: PersonEntity;
}

export interface CanStartExtractionInput {
  timeline: CanonicalTimelineMessage[];
  bindings: SpeakerPersonBinding[];
}

export interface SpeakerBindingGateResult {
  ok: boolean;
  unresolvedSpeakerLabels: string[];
}

export interface CorrectionToCanonicalInputMessageInput {
  correctionId: string;
  timestamp: string;
  speaker: string;
  text: string;
  replyTo?: string[];
}

export function deriveSuggestedSpeakerBindings(input: DeriveSuggestedSpeakerBindingsInput): SpeakerPersonBinding[] {
  return uniqueSpeakerLabels(input.timeline).map((sourceSpeakerLabel) =>
    speakerPersonBindingSchema.parse({
      id: createStableBindingId(input.workspaceId, input.sourceDocumentId, sourceSpeakerLabel),
      workspaceId: input.workspaceId,
      sourceDocumentId: input.sourceDocumentId,
      sourceSpeakerId: createStableSourceSpeakerId(sourceSpeakerLabel),
      sourceSpeakerLabel,
      action: "unknown",
      status: "suggested",
      confirmedByUser: false
    })
  );
}

export function confirmSpeakerBinding(input: ConfirmSpeakerBindingInput): ConfirmedSpeakerBinding {
  const person = createPersonForBinding(input);
  const personId = input.action === "create_new" ? person?.id : input.personId;

  if (input.action === "bind_existing" && !personId) {
    throw new Error("bind_existing speaker binding requires personId.");
  }

  const binding = speakerPersonBindingSchema.parse({
    id: createStableBindingId(input.workspaceId, input.sourceDocumentId, input.sourceSpeakerLabel),
    workspaceId: input.workspaceId,
    sourceDocumentId: input.sourceDocumentId,
    sourceSpeakerId: createStableSourceSpeakerId(input.sourceSpeakerLabel),
    sourceSpeakerLabel: input.sourceSpeakerLabel,
    action: input.action,
    status: "confirmed",
    confirmedByUser: true,
    confirmedAt: input.confirmedAt,
    ...(personId ? { personId } : {})
  });

  return person ? { binding, person } : { binding };
}

export function canStartExtractionForTimeline(input: CanStartExtractionInput): SpeakerBindingGateResult {
  const confirmedLabels = new Set(
    input.bindings
      .filter((binding) => binding.status === "confirmed" && binding.confirmedByUser)
      .map((binding) => binding.sourceSpeakerLabel)
  );
  const unresolvedSpeakerLabels = uniqueSpeakerLabels(input.timeline).filter((label) => !confirmedLabels.has(label));
  return {
    ok: unresolvedSpeakerLabels.length === 0,
    unresolvedSpeakerLabels
  };
}

export function correctionToCanonicalInputMessage(input: CorrectionToCanonicalInputMessageInput): CanonicalInputMessage {
  return {
    message_id: `msg_${input.correctionId}`,
    timestamp: input.timestamp,
    speaker: input.speaker,
    text: input.text,
    reply_to: input.replyTo ?? []
  };
}

function createPersonForBinding(input: ConfirmSpeakerBindingInput): PersonEntity | undefined {
  if (input.action !== "create_new") {
    return undefined;
  }
  if (!input.displayName) {
    throw new Error("create_new speaker binding requires displayName.");
  }
  return personEntitySchema.parse({
    id: createStablePersonId(input.workspaceId, input.displayName),
    workspaceId: input.workspaceId,
    displayName: input.displayName,
    aliases: [input.sourceSpeakerLabel],
    personType: "known_person",
    createdAt: input.confirmedAt,
    updatedAt: input.confirmedAt
  });
}

function uniqueSpeakerLabels(timeline: CanonicalTimelineMessage[]): string[] {
  return [...new Set(timeline.map((message) => message.sourceSpeakerLabel))].sort((left, right) =>
    left.localeCompare(right, "zh-Hans-CN")
  );
}

function createStableBindingId(workspaceId: string, sourceDocumentId: string, sourceSpeakerLabel: string): string {
  return `bind_${stableHash(workspaceId, sourceDocumentId, sourceSpeakerLabel)}`;
}

function createStableSourceSpeakerId(sourceSpeakerLabel: string): string {
  return `speaker_${stableHash(sourceSpeakerLabel)}`;
}

function createStablePersonId(workspaceId: string, displayName: string): string {
  return `person_${stableHash(workspaceId, displayName)}`;
}

function stableHash(...parts: string[]): string {
  return createHash("sha256").update(parts.join("\n")).digest("hex").slice(0, 16);
}
