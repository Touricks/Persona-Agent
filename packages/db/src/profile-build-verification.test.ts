// Pure unit tests for the DB-free Profile Build verification module: deterministic pointer repair
// and its red-line reverse cases, dry-run/authoritative parity, noEvidenceReason redaction, and the
// ADR-015 §3 Chinese frequency red line. No Postgres is touched; all inputs are injected fixtures.
import { describe, expect, test } from "vitest";
import type { CandidateObservation, ProfileSection } from "@persona-memory/contracts";
import {
  buildVerificationContext,
  dryRunVerifyCandidates,
  hasUnsupportedNumericOrFrequencyClaim,
  redactNoEvidenceReason,
  verifyCandidateObservation,
  type ProfileExtractionCanonicalMessage,
  type ProfileExtractionSpeakerBinding,
  type ProfileExtractionTargetRole,
  type VerificationContextInput
} from "./profile-build-verification";

const targetRole: ProfileExtractionTargetRole = { id: "role_target", displayName: "Target", profileClass: "target" };

// Builds one canonical message fixture with sensible defaults.
function message(overrides: Partial<ProfileExtractionCanonicalMessage> & Pick<ProfileExtractionCanonicalMessage, "id" | "sourceDocumentId" | "sourceMessageId" | "text">): ProfileExtractionCanonicalMessage {
  return {
    orderIndex: 0,
    sourceSpeakerLabel: "Speaker A",
    sourceSpan: {},
    origin: "human",
    timestamp: null,
    ...overrides
  };
}

// Builds a confirmed target-speaker binding for a source document.
function targetBinding(sourceDocumentId: string): ProfileExtractionSpeakerBinding {
  return {
    sourceDocumentId,
    sourceSpeakerLabel: "Speaker A",
    workspaceRoleId: targetRole.id,
    workspaceRoleDisplayName: "Target",
    profileClass: "target",
    action: "bind_existing_target"
  };
}

// Assembles a single-source verification context input around one message text.
function singleSourceInput(text: string): VerificationContextInput {
  return {
    messages: [message({ id: "cm1", sourceDocumentId: "doc1", sourceMessageId: "m1", text })],
    sourceDocumentIds: ["doc1"],
    speakerBindings: [targetBinding("doc1")],
    targetRoles: [targetRole]
  };
}

// Builds a candidate observation with one evidence pointer.
function observation(messageId: string, quote: string, claim = "Target claim."): CandidateObservation {
  return { claim, evidencePointers: [{ messageId, quote }] };
}

const dialogueStyle: ProfileSection = "dialogue_style";
const relationshipMemory: ProfileSection = "relationship_memory";
const roleProfile: ProfileSection = "role_profile";

// The 07101623Test dual-target speaker map: 说话人 1 -> 我 (target), 说话人 2 -> 字节一面面试官 (target),
// 说话人 3 -> other. All labels carry the interior space the workspace binding stores.
const selfRole: ProfileExtractionTargetRole = { id: "role_self", displayName: "我", profileClass: "target" };
const interviewerRole: ProfileExtractionTargetRole = { id: "role_interviewer", displayName: "字节一面面试官", profileClass: "target" };

// Assembles the dual-target verification context input around three canonical messages.
function dualTargetInput(): VerificationContextInput {
  return {
    messages: [
      message({ id: "cm1", sourceDocumentId: "doc1", sourceMessageId: "m1", sourceSpeakerLabel: "说话人 1", text: "我准备了项目复盘和算法题。" }),
      message({ id: "cm2", sourceDocumentId: "doc1", sourceMessageId: "m2", sourceSpeakerLabel: "说话人 2", text: "请你先做个自我介绍吧。" }),
      message({ id: "cm3", sourceDocumentId: "doc1", sourceMessageId: "m3", sourceSpeakerLabel: "说话人 3", text: "旁边的同学在小声讨论。" })
    ],
    sourceDocumentIds: ["doc1"],
    speakerBindings: [
      { sourceDocumentId: "doc1", sourceSpeakerLabel: "说话人 1", workspaceRoleId: "role_self", workspaceRoleDisplayName: "我", profileClass: "target", action: "bind_existing_target" },
      { sourceDocumentId: "doc1", sourceSpeakerLabel: "说话人 2", workspaceRoleId: "role_interviewer", workspaceRoleDisplayName: "字节一面面试官", profileClass: "target", action: "bind_existing_target" },
      { sourceDocumentId: "doc1", sourceSpeakerLabel: "说话人 3", workspaceRoleId: null, workspaceRoleDisplayName: null, profileClass: "other", action: "other" }
    ],
    targetRoles: [selfRole, interviewerRole]
  };
}

// Builds a relationship observation citing one message, with an optional counterpart scope hint.
function relationshipObservation(messageId: string, quote: string, claim: string, counterpartSpeakerLabel?: string): CandidateObservation {
  return {
    claim,
    evidencePointers: [{ messageId, quote }],
    ...(counterpartSpeakerLabel === undefined ? {} : { scopeHint: { counterpartSpeakerLabel } })
  };
}

describe("deterministic pointer repair", () => {
  test("repairs a mis-transcribed message id when the quote uniquely and exactly locates one message", () => {
    const context = buildVerificationContext(singleSourceInput("I keep my messages concise and clear."));

    const decision = verifyCandidateObservation(context, "Target", dialogueStyle, observation("wrong_id", "concise and clear"));

    expect(decision.rejectionReason).toBeUndefined();
    expect(decision.targetRoleId).toBe("role_target");
    expect(decision.pointerRepaired).toBe(true);
    // Repaired pointer participates downstream in qualified src{N} form; evidence derives from the resolved message.
    expect(decision.effectiveObservation.evidencePointers[0]?.messageId).toBe("src1:m1");
    expect(decision.evidence).toHaveLength(1);
    expect(decision.evidence[0]).toMatchObject({ sourceDocumentId: "doc1", sourceMessageId: "m1", quoteMatchStatus: "exact" });
  });

  test("does not repair when the quote exactly matches multiple messages across sources", () => {
    const shared = "we value concise and clear notes";
    const context = buildVerificationContext({
      messages: [
        message({ id: "cm1", sourceDocumentId: "doc1", sourceMessageId: "m1", text: shared }),
        message({ id: "cm2", sourceDocumentId: "doc2", sourceMessageId: "m9", text: shared })
      ],
      sourceDocumentIds: ["doc1", "doc2"],
      speakerBindings: [targetBinding("doc1"), targetBinding("doc2")],
      targetRoles: [targetRole]
    });

    const decision = verifyCandidateObservation(context, "Target", dialogueStyle, observation("wrong_id", "concise and clear"));

    expect(decision.pointerRepaired).toBeUndefined();
    expect(decision.rejectionReason).toBe("message_outside_build_scope");
    expect(decision.evidence).toHaveLength(0);
  });

  test("does not repair when the quote only matches after normalization (no exact hit)", () => {
    const context = buildVerificationContext(singleSourceInput("Concise   And Clear"));

    const decision = verifyCandidateObservation(context, "Target", dialogueStyle, observation("wrong_id", "concise and clear"));

    expect(decision.pointerRepaired).toBeUndefined();
    expect(decision.rejectionReason).toBe("message_outside_build_scope");
  });

  test("does not repair an ambiguous bare message id that resolves to multiple messages", () => {
    const context = buildVerificationContext({
      messages: [
        message({ id: "cm1", sourceDocumentId: "doc1", sourceMessageId: "m1", text: "first source distinct text" }),
        message({ id: "cm2", sourceDocumentId: "doc2", sourceMessageId: "m1", text: "second source distinct text" })
      ],
      sourceDocumentIds: ["doc1", "doc2"],
      speakerBindings: [targetBinding("doc1"), targetBinding("doc2")],
      targetRoles: [targetRole]
    });

    const decision = verifyCandidateObservation(context, "Target", dialogueStyle, observation("m1", "first source distinct text"));

    expect(decision.pointerRepaired).toBeUndefined();
    expect(decision.rejectionReason).toBe("message_outside_build_scope");
  });

  test("resolves colliding bare source message ids through their qualified src{N} form without repair", () => {
    const context = buildVerificationContext({
      messages: [
        message({ id: "cm1", sourceDocumentId: "doc1", sourceMessageId: "m1", text: "first source distinct text" }),
        message({ id: "cm2", sourceDocumentId: "doc2", sourceMessageId: "m1", text: "second source distinct text" })
      ],
      sourceDocumentIds: ["doc1", "doc2"],
      speakerBindings: [targetBinding("doc1"), targetBinding("doc2")],
      targetRoles: [targetRole]
    });

    const first = verifyCandidateObservation(context, "Target", dialogueStyle, observation("src1:m1", "first source distinct text"));
    const second = verifyCandidateObservation(context, "Target", dialogueStyle, observation("src2:m1", "second source distinct text"));

    expect(first.pointerRepaired).toBeUndefined();
    expect(first.rejectionReason).toBeUndefined();
    expect(first.evidence[0]).toMatchObject({ sourceDocumentId: "doc1", sourceMessageId: "m1" });
    expect(second.pointerRepaired).toBeUndefined();
    expect(second.rejectionReason).toBeUndefined();
    expect(second.evidence[0]).toMatchObject({ sourceDocumentId: "doc2", sourceMessageId: "m1" });
  });
});

describe("dry-run and authoritative parity", () => {
  test("dryRunVerifyCandidates returns the same per-candidate verdict as verifyCandidateObservation (including repair)", () => {
    const input: VerificationContextInput = singleSourceInput("I keep my messages concise and clear.");
    const candidates = [
      { targetRoleHint: "Target", section: dialogueStyle, observation: observation("src1:m1", "concise and clear") },
      { targetRoleHint: "Target", section: dialogueStyle, observation: observation("src1:m1", "text that is not present") },
      { targetRoleHint: "Target", section: dialogueStyle, observation: observation("wrong_id", "concise and clear") }
    ];
    const context = buildVerificationContext(input);

    const dryRun = dryRunVerifyCandidates({ ...input, candidates });

    candidates.forEach((candidate, index) => {
      const authoritative = verifyCandidateObservation(context, candidate.targetRoleHint, candidate.section, candidate.observation);
      const accepted = authoritative.rejectionReason === undefined && authoritative.targetRoleId !== undefined;
      expect(dryRun[index]?.decision).toBe(accepted ? "accept" : "reject");
      expect(dryRun[index]?.rejectionReason).toBe(authoritative.rejectionReason);
      expect(dryRun[index]?.pointerRepaired).toBe(authoritative.pointerRepaired);
    });
    expect(dryRun.map((decision) => decision.decision)).toEqual(["accept", "reject", "accept"]);
    expect(dryRun[2]?.pointerRepaired).toBe(true);
  });
});

describe("synthetic speech exclusion (ADR-003 A2, E5)", () => {
  test("a synthetic message never grounds evidence for any section, even with a verbatim quote", () => {
    const input: VerificationContextInput = {
      messages: [
        message({ id: "cm1", sourceDocumentId: "doc1", sourceMessageId: "m1", text: "我一直觉得计划比运气可靠。", origin: "synthetic" }),
        message({ id: "cm2", sourceDocumentId: "doc1", sourceMessageId: "m2", text: "I keep my messages concise and clear." })
      ],
      sourceDocumentIds: ["doc1"],
      speakerBindings: [targetBinding("doc1")],
      targetRoles: [targetRole]
    };
    const context = buildVerificationContext(input);

    const syntheticBacked = verifyCandidateObservation(
      context,
      "Target",
      dialogueStyle,
      observation("src1:m1", "计划比运气可靠")
    );
    const humanBacked = verifyCandidateObservation(context, "Target", dialogueStyle, observation("src1:m2", "concise and clear"));

    expect(syntheticBacked.rejectionReason).toBe("synthetic_speech_excluded");
    expect(syntheticBacked.evidence).toEqual([]);
    expect(humanBacked.rejectionReason).toBeUndefined();

    // Dry-run parity: the in-loop policy tool reports the same verdict.
    const dryRun = dryRunVerifyCandidates({
      ...input,
      candidates: [{ targetRoleHint: "Target", section: dialogueStyle, observation: observation("src1:m1", "计划比运气可靠") }]
    });
    expect(dryRun[0]?.decision).toBe("reject");
    expect(dryRun[0]?.rejectionReason).toBe("synthetic_speech_excluded");
  });
});

describe("noEvidenceReason redaction guard", () => {
  test("redacts a verbatim contiguous source fragment and counts it", () => {
    const scopeMessages = [{ text: "我每天早上六点准时起床跑步锻炼身体" }];
    const reason = "目标缺少可核验证据，但来源里出现了『每天早上六点准时起床跑步』这样的原文片段。";

    const result = redactNoEvidenceReason(reason, scopeMessages);

    expect(result.redactedCount).toBe(1);
    expect(result.sanitized).toContain("[REDACTED]");
    expect(result.sanitized).not.toContain("每天早上六点准时起床跑步");
  });

  test("leaves an abstract paraphrased reason unchanged", () => {
    const scopeMessages = [{ text: "我每天早上六点准时起床跑步锻炼身体" }];
    const reason = "目标角色在本次来源中缺少可核验的引文证据。";

    const result = redactNoEvidenceReason(reason, scopeMessages);

    expect(result.redactedCount).toBe(0);
    expect(result.sanitized).toBe(reason);
  });
});

describe("Chinese frequency red line (ADR-015 §3)", () => {
  test("rejects a Chinese frequency claim not grounded in evidence", () => {
    expect(hasUnsupportedNumericOrFrequencyClaim("目标总是准时到场", [])).toBe(true);
    expect(hasUnsupportedNumericOrFrequencyClaim("目标每天都写日记", [])).toBe(true);
  });

  test("accepts a Chinese frequency claim when the same word appears in evidence", () => {
    expect(hasUnsupportedNumericOrFrequencyClaim("目标总是准时到场", ["他总是提前到场"])).toBe(false);
  });

  test("does not reject a qualitative claim with no numeric or frequency token", () => {
    expect(hasUnsupportedNumericOrFrequencyClaim("目标喜欢简洁的表达", [])).toBe(false);
  });

  test("still rejects an ungrounded Chinese frequency claim through the full verification path", () => {
    const context = buildVerificationContext(singleSourceInput("目标总是简洁清晰地表达"));

    // Claim asserts "总是" but the cited quote omits it: ungrounded frequency claim, rejected.
    const rejected = verifyCandidateObservation(context, "Target", dialogueStyle, observation("src1:m1", "简洁清晰", "目标总是简洁清晰"));
    // Same frequency word appears verbatim in the cited quote: grounded, accepted.
    const accepted = verifyCandidateObservation(context, "Target", dialogueStyle, observation("src1:m1", "总是简洁清晰", "目标总是简洁清晰"));

    expect(rejected.rejectionReason).toBe("unsupported_numeric_or_frequency_claim");
    expect(accepted.rejectionReason).toBeUndefined();
  });
});

describe("dual-target relationship counterpart", () => {
  // A: another target's speech grounds a relationship_memory observation for 我 when the accepted scope
  // hint names that target by its source speaker label (说话人 2).
  test("accepts a counterpart named by source speaker label", () => {
    const context = buildVerificationContext(dualTargetInput());

    const decision = verifyCandidateObservation(
      context,
      "我",
      relationshipMemory,
      relationshipObservation("m2", "自我介绍", "我在面试里配合面试官完成了自我介绍", "说话人 2")
    );

    expect(decision.rejectionReason).toBeUndefined();
    expect(decision.targetRoleId).toBe("role_self");
    expect(decision.evidence).toHaveLength(1);
    expect(decision.evidence[0]?.speakerRoleId).toBe("role_interviewer");
  });

  // B: the same counterpart named by its workspace role display name (字节一面面试官) is equally accepted.
  test("accepts a counterpart named by role display name", () => {
    const context = buildVerificationContext(dualTargetInput());

    const decision = verifyCandidateObservation(
      context,
      "我",
      relationshipMemory,
      relationshipObservation("m2", "自我介绍", "我在面试里配合面试官完成了自我介绍", "字节一面面试官")
    );

    expect(decision.rejectionReason).toBeUndefined();
    expect(decision.evidence).toHaveLength(1);
  });

  // C: a scope hint that names a different label (说话人 3), or no hint at all, leaves the other target's
  // speech inadmissible for 我 — the dual-target relaxation is scoped strictly to the named counterpart.
  test("rejects when the counterpart label does not match the cited speaker", () => {
    const context = buildVerificationContext(dualTargetInput());

    const mismatched = verifyCandidateObservation(
      context,
      "我",
      relationshipMemory,
      relationshipObservation("m2", "自我介绍", "我在面试里配合面试官完成了自我介绍", "说话人 3")
    );
    const missingHint = verifyCandidateObservation(
      context,
      "我",
      relationshipMemory,
      relationshipObservation("m2", "自我介绍", "我在面试里配合面试官完成了自我介绍")
    );

    expect(mismatched.rejectionReason).toBe("target_role_mismatch");
    expect(missingHint.rejectionReason).toBe("target_role_mismatch");
  });

  // D: the dual-target relaxation is relationship-only — another target's speech never grounds a
  // non-relationship section for 我, even with a matching counterpart hint.
  test("rejects another target's speech for a non-relationship section", () => {
    const context = buildVerificationContext(dualTargetInput());

    const decision = verifyCandidateObservation(
      context,
      "我",
      roleProfile,
      relationshipObservation("m2", "自我介绍", "我的自我介绍表明我准备充分", "说话人 2")
    );

    expect(decision.rejectionReason).toBe("target_role_mismatch");
  });
});

describe("numeric red line label stripping", () => {
  // E: a bound speaker label written without its interior space (说话人2) inside an otherwise
  // number-free claim must not read as the quantity 2, so the full path accepts it.
  test("does not flag a speaker label as a numeric claim", () => {
    const context = buildVerificationContext(dualTargetInput());

    const decision = verifyCandidateObservation(
      context,
      "我",
      relationshipMemory,
      relationshipObservation("m2", "自我介绍", "我配合说话人2完成了自我介绍", "说话人 2")
    );

    expect(decision.rejectionReason).toBeUndefined();
    expect(decision.evidence).toHaveLength(1);
  });

  // F: a genuine quantity (9点) in the claim, ungrounded by any evidence quote, still trips the red line
  // even though the counterpart label passed the role check.
  test("still flags a genuine ungrounded quantity", () => {
    const context = buildVerificationContext(dualTargetInput());

    const decision = verifyCandidateObservation(
      context,
      "我",
      relationshipMemory,
      relationshipObservation("m2", "自我介绍", "说话人2按9点开始面试引导我自我介绍", "说话人 2")
    );

    expect(decision.rejectionReason).toBe("unsupported_numeric_or_frequency_claim");
  });

  // G: unit-level coverage of the whitespace-insensitive label stripping and the pure-numeric guard.
  test("strips ignored labels whitespace-insensitively before extracting numeric tokens", () => {
    // The label 说话人 2 masks 说话人2 in the claim (no residual quantity signal remains).
    expect(hasUnsupportedNumericOrFrequencyClaim("配合说话人2完成", [], ["说话人 2"])).toBe(false);
    // Without the ignored label the same 2 reads as an ungrounded quantity.
    expect(hasUnsupportedNumericOrFrequencyClaim("配合说话人2完成", [])).toBe(true);
    // A pure-numeric label is never stripped, so a real count still trips the line.
    expect(hasUnsupportedNumericOrFrequencyClaim("迟到2次", [], ["2"])).toBe(true);
    // Stripping a name label leaves the genuine quantity: ungrounded rejects, grounded passes.
    expect(hasUnsupportedNumericOrFrequencyClaim("我做了9点的自我介绍", [], ["我"])).toBe(true);
    expect(hasUnsupportedNumericOrFrequencyClaim("我做了9点的自我介绍", ["9点开始"], ["我"])).toBe(false);
  });
});

describe("dual-target dry-run and authoritative parity", () => {
  test("dryRunVerifyCandidates matches verifyCandidateObservation for accept and counterpart-mismatch reject", () => {
    const input = dualTargetInput();
    const candidates = [
      {
        targetRoleHint: "我",
        section: relationshipMemory,
        observation: relationshipObservation("m2", "自我介绍", "我在面试里配合面试官完成了自我介绍", "说话人 2")
      },
      {
        targetRoleHint: "我",
        section: relationshipMemory,
        observation: relationshipObservation("m2", "自我介绍", "我在面试里配合面试官完成了自我介绍", "说话人 3")
      }
    ];
    const context = buildVerificationContext(input);

    const dryRun = dryRunVerifyCandidates({ ...input, candidates });

    candidates.forEach((candidate, index) => {
      const authoritative = verifyCandidateObservation(context, candidate.targetRoleHint, candidate.section, candidate.observation);
      const accepted = authoritative.rejectionReason === undefined && authoritative.targetRoleId !== undefined;
      expect(dryRun[index]?.decision).toBe(accepted ? "accept" : "reject");
      expect(dryRun[index]?.rejectionReason).toBe(authoritative.rejectionReason);
      expect(dryRun[index]?.pointerRepaired).toBe(authoritative.pointerRepaired);
    });
    expect(dryRun.map((decision) => decision.decision)).toEqual(["accept", "reject"]);
    expect(dryRun[1]?.rejectionReason).toBe("target_role_mismatch");
  });
});
