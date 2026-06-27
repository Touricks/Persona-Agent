import { createHash } from "node:crypto";

import {
  evidenceWindowSchema,
  type CanonicalTimelineMessage,
  type EvidenceWindow,
  type SpeakerPersonBinding
} from "@persona-agent/contracts";

export interface WindowBuildPolicy {
  version: string;
  maxMessages: number;
  overlapMessages: number;
  maxTimeGapMinutes: number;
}

export interface BuildEvidenceWindowsInput {
  workspaceId: string;
  sourceDocumentId: string;
  timeline: CanonicalTimelineMessage[];
  speakerBindings: SpeakerPersonBinding[];
  createdAt: string;
  policy: WindowBuildPolicy;
}

interface TimelineSegment {
  messages: CanonicalTimelineMessage[];
  openedByTimeGap: boolean;
}

export function buildEvidenceWindows(input: BuildEvidenceWindowsInput): EvidenceWindow[] {
  if (input.timeline.length === 0) {
    return [];
  }

  validatePolicy(input.policy);

  const orderedMessages = [...input.timeline].sort((left, right) => left.orderIndex - right.orderIndex);
  const overlapGroupId = `win_group_${stableHash(
    input.workspaceId,
    input.sourceDocumentId,
    input.policy.version,
    orderedMessages.map((message) => message.id).join("|")
  )}`;
  const segments = splitByTimeGap(orderedMessages, input.policy.maxTimeGapMinutes);

  return segments.flatMap((segment) =>
    buildSegmentWindows({
      ...input,
      segment,
      overlapGroupId
    })
  );
}

function buildSegmentWindows(
  input: BuildEvidenceWindowsInput & { segment: TimelineSegment; overlapGroupId: string }
): EvidenceWindow[] {
  const windows: EvidenceWindow[] = [];
  let startIndex = 0;

  while (startIndex < input.segment.messages.length) {
    const endIndex = Math.min(startIndex + input.policy.maxMessages, input.segment.messages.length);
    const messages = input.segment.messages.slice(startIndex, endIndex);
    const isOverlapped = startIndex > 0;
    const buildReason =
      isOverlapped ? "overlap" : input.segment.openedByTimeGap ? "time_gap" : "max_messages";
    windows.push(createEvidenceWindow({ ...input, messages, buildReason }));

    if (endIndex >= input.segment.messages.length) {
      break;
    }

    const nextStartIndex = endIndex - input.policy.overlapMessages;
    startIndex = nextStartIndex > startIndex ? nextStartIndex : endIndex;
  }

  return windows;
}

function createEvidenceWindow(
  input: BuildEvidenceWindowsInput & {
    messages: CanonicalTimelineMessage[];
    buildReason: EvidenceWindow["buildReason"];
    overlapGroupId: string;
  }
): EvidenceWindow {
  const messageIds = input.messages.map((message) => message.id);
  const firstMessage = input.messages[0];
  const lastMessage = input.messages[input.messages.length - 1];

  if (!firstMessage || !lastMessage) {
    throw new Error("Evidence window requires at least one message.");
  }

  return evidenceWindowSchema.parse({
    id: `win_${stableHash(input.workspaceId, input.sourceDocumentId, input.policy.version, messageIds.join("|"))}`,
    workspaceId: input.workspaceId,
    sourceDocumentId: input.sourceDocumentId,
    policyVersion: input.policy.version,
    messageIds,
    participantPersonIds: resolveParticipantPersonIds(input.messages, input.speakerBindings),
    unresolvedSpeakerLabels: resolveUnresolvedSpeakerLabels(input.messages, input.speakerBindings),
    startTimestamp: firstMessage.timestamp,
    endTimestamp: lastMessage.timestamp,
    buildReason: input.buildReason,
    overlapGroupId: input.overlapGroupId,
    createdAt: input.createdAt
  });
}

function splitByTimeGap(messages: CanonicalTimelineMessage[], maxTimeGapMinutes: number): TimelineSegment[] {
  const segments: TimelineSegment[] = [];
  let currentMessages: CanonicalTimelineMessage[] = [];
  let openedByTimeGap = false;

  for (const message of messages) {
    const previous = currentMessages[currentMessages.length - 1];
    if (previous && minutesBetween(previous.timestamp, message.timestamp) > maxTimeGapMinutes) {
      segments.push({ messages: currentMessages, openedByTimeGap });
      currentMessages = [];
      openedByTimeGap = true;
    }
    currentMessages.push(message);
  }

  if (currentMessages.length > 0) {
    segments.push({ messages: currentMessages, openedByTimeGap });
  }

  return segments;
}

function resolveParticipantPersonIds(
  messages: CanonicalTimelineMessage[],
  speakerBindings: SpeakerPersonBinding[]
): string[] {
  const messageSpeakerLabels = new Set(messages.map((message) => message.sourceSpeakerLabel));
  return [
    ...new Set(
      speakerBindings
        .filter(
          (binding) =>
            messageSpeakerLabels.has(binding.sourceSpeakerLabel) &&
            binding.status === "confirmed" &&
            binding.confirmedByUser &&
            binding.personId
        )
        .map((binding) => binding.personId as string)
    )
  ].sort((left, right) => left.localeCompare(right));
}

function resolveUnresolvedSpeakerLabels(
  messages: CanonicalTimelineMessage[],
  speakerBindings: SpeakerPersonBinding[]
): string[] {
  const confirmedLabels = new Set(
    speakerBindings
      .filter((binding) => binding.status === "confirmed" && binding.confirmedByUser)
      .map((binding) => binding.sourceSpeakerLabel)
  );
  return [...new Set(messages.map((message) => message.sourceSpeakerLabel))]
    .filter((label) => !confirmedLabels.has(label))
    .sort((left, right) => left.localeCompare(right, "zh-Hans-CN"));
}

function validatePolicy(policy: WindowBuildPolicy): void {
  if (!policy.version) {
    throw new Error("Window policy requires a version.");
  }
  if (!Number.isInteger(policy.maxMessages) || policy.maxMessages < 1) {
    throw new Error("Window policy maxMessages must be a positive integer.");
  }
  if (!Number.isInteger(policy.overlapMessages) || policy.overlapMessages < 0) {
    throw new Error("Window policy overlapMessages must be a nonnegative integer.");
  }
  if (policy.overlapMessages >= policy.maxMessages) {
    throw new Error("Window policy overlapMessages must be smaller than maxMessages.");
  }
  if (!Number.isFinite(policy.maxTimeGapMinutes) || policy.maxTimeGapMinutes < 0) {
    throw new Error("Window policy maxTimeGapMinutes must be nonnegative.");
  }
}

function minutesBetween(leftTimestamp: string, rightTimestamp: string): number {
  const left = Date.parse(leftTimestamp);
  const right = Date.parse(rightTimestamp);
  return Math.abs(right - left) / 60_000;
}

function stableHash(...parts: string[]): string {
  return createHash("sha256").update(parts.join("\n")).digest("hex").slice(0, 16);
}
