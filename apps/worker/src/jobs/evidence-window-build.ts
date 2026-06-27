import {
  evidenceWindowBuildJobPayloadSchema,
  type CanonicalTimelineMessage,
  type EvidenceWindow,
  type EvidenceWindowBuildJobPayload,
  type SpeakerPersonBinding
} from "@persona-agent/contracts";
import { buildEvidenceWindows, type WindowBuildPolicy } from "@persona-agent/persona-core";

export interface BuildEvidenceWindowJobInput {
  payload: EvidenceWindowBuildJobPayload;
  timeline: CanonicalTimelineMessage[];
  speakerBindings: SpeakerPersonBinding[];
  policy: WindowBuildPolicy;
  createdAt: string;
}

export interface EvidenceWindowBuildDependencies {
  loadTimeline(payload: EvidenceWindowBuildJobPayload): Promise<CanonicalTimelineMessage[]>;
  loadSpeakerBindings(payload: EvidenceWindowBuildJobPayload): Promise<SpeakerPersonBinding[]>;
  saveEvidenceWindows(windows: EvidenceWindow[]): Promise<void>;
  now(): string;
}

export function buildEvidenceWindowJobInput(input: BuildEvidenceWindowJobInput): EvidenceWindow[] {
  const payload = evidenceWindowBuildJobPayloadSchema.parse(input.payload);
  return buildEvidenceWindows({
    workspaceId: payload.workspaceId,
    sourceDocumentId: payload.sourceDocumentId,
    timeline: input.timeline,
    speakerBindings: input.speakerBindings,
    policy: input.policy,
    createdAt: input.createdAt
  });
}

export function createEvidenceWindowBuildHandler(dependencies: EvidenceWindowBuildDependencies) {
  return async function evidenceWindowBuildHandler(payload: unknown): Promise<void> {
    const parsedPayload = evidenceWindowBuildJobPayloadSchema.parse(payload);
    const timeline = await dependencies.loadTimeline(parsedPayload);
    const speakerBindings = await dependencies.loadSpeakerBindings(parsedPayload);
    const windows = buildEvidenceWindowJobInput({
      payload: parsedPayload,
      timeline,
      speakerBindings,
      policy: {
        version: parsedPayload.windowPolicyVersion,
        maxMessages: 12,
        overlapMessages: 2,
        maxTimeGapMinutes: 30
      },
      createdAt: dependencies.now()
    });
    await dependencies.saveEvidenceWindows(windows);
  };
}
