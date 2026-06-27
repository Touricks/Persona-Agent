import { describe, expect, it } from "vitest";

import type { EvidenceRef, ObservationRecord } from "@persona-agent/contracts";
import { decisionProfileSchema, dialogueProfileSchema } from "@persona-agent/contracts";
import { aggregateDecisionProfile, aggregateDialogueProfile } from "@persona-agent/persona-core";

const generatedAt = "2026-06-27T00:00:00.000Z";

describe("Dialogue and Decision aggregation boundaries", () => {
  it("keeps dialogue and decision observations in their own fixed schema paths", () => {
    const directnessRef = evidenceRef("evref_dialogue", "msg_1", "evdedupe_dialogue");
    const decisionRef = evidenceRef("evref_decision", "msg_2", "evdedupe_decision");
    const refs = new Map([
      [directnessRef.id, directnessRef],
      [decisionRef.id, decisionRef]
    ]);
    const records = [
      observationRecord("obs_dialogue", "dialogue", { domain: "dialogue", key: "directness" }, [
        directnessRef.id
      ]),
      observationRecord("obs_decision", "decision", { domain: "decision", key: "problem_framing" }, [
        decisionRef.id
      ])
    ];

    const dialogue = aggregateDialogueProfile({
      workspaceId: "ws_test",
      personId: "person_test",
      snapshotId: "snap_test",
      observationRecords: records,
      evidenceRefsById: refs,
      generatedAt
    });
    const decision = aggregateDecisionProfile({
      workspaceId: "ws_test",
      personId: "person_test",
      snapshotId: "snap_test",
      observationRecords: records,
      evidenceRefsById: refs,
      generatedAt
    });

    expect(dialogueProfileSchema.parse(dialogue).patterns).toEqual({
      directness: [
        expect.objectContaining({
          patternKey: { domain: "dialogue", key: "directness" },
          observationIds: ["obs_dialogue"]
        })
      ]
    });
    expect(decisionProfileSchema.parse(decision).patterns).toEqual({
      problem_framing: [
        expect.objectContaining({
          patternKey: { domain: "decision", key: "problem_framing" },
          observationIds: ["obs_decision"]
        })
      ]
    });
  });
});

function evidenceRef(id: string, canonicalMessageId: string, dedupeKey: string): EvidenceRef {
  return {
    id,
    workspaceId: "ws_test",
    sourceDocumentId: "src_test",
    evidenceWindowId: "win_test",
    canonicalMessageId,
    sourceMessageId: canonicalMessageId.replace("msg", "source"),
    speakerPersonId: "person_test",
    timestamp: "2026-06-27T00:00:00.000Z",
    quote: "quote",
    sourceSpan: {
      startOffset: 0,
      endOffset: 5
    },
    quoteMatchStatus: "exact",
    dedupeKey,
    createdAt: generatedAt
  };
}

function observationRecord(
  id: string,
  domain: ObservationRecord["domain"],
  patternKey: ObservationRecord["patternKey"],
  evidenceRefIds: string[]
): ObservationRecord {
  return {
    id,
    workspaceId: "ws_test",
    personId: "person_test",
    sourceDocumentId: "src_test",
    evidenceWindowId: "win_test",
    domain,
    patternKey,
    claim: `${id} claim`,
    evidenceRefIds,
    counterEvidenceRefIds: [],
    firstObservedAt: generatedAt,
    lastObservedAt: generatedAt,
    validationStatus: "validated",
    createdAt: generatedAt
  };
}
