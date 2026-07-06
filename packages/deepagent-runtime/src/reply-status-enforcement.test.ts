// DeepAgent runtime tests for reply-status toolcall enforcement.
import { replyStatusReasonCodeSchema } from "@persona-memory/contracts";
import { describe, expect, it } from "vitest";
import {
  assessPersonaReplyStatus,
  buildPersonaReplyGenerateInput,
  parsePersonaChatFinalOutput
} from "./index";

describe("Persona Chat reply-status enforcement", () => {
  it("locks answered status when retrieved profile context has no ambiguity or missing signals", () => {
    const statusToolCall = assessPersonaReplyStatus({
      workspaceId: "workspace_1",
      sessionId: "session_1",
      userMessageId: "message_1",
      resolvedRoleIds: ["role_1"],
      retrievedProfileBlockIds: ["block_1"],
      questionOrMessage: "How would they answer?",
      ambiguitySignals: [],
      missingProfileSignals: []
    });

    expect(statusToolCall.toolName).toBe("assess_persona_reply_status");
    expect(statusToolCall.surface.runtime).toBe("policy_tool");
    expect(statusToolCall.surface.dbWritePermission).toBe("trace_only");
    expect(statusToolCall.decision).toMatchObject({
      status: "answered",
      reasonCode: "ok_profile_context",
      profileBlockIds: ["block_1"]
    });
  });

  it("branches to clarification or a voice-only answered turn before final reply input", () => {
    const clarification = assessPersonaReplyStatus({
      workspaceId: "workspace_1",
      sessionId: "session_1",
      userMessageId: "message_1",
      resolvedRoleIds: ["role_1", "role_2"],
      retrievedProfileBlockIds: ["block_1"],
      questionOrMessage: "What about them?",
      ambiguitySignals: ["counterpart role is ambiguous"],
      missingProfileSignals: []
    });
    // ADR-017 revision (b): zero retrieved blocks with no ambiguity/missing signals is a legitimate
    // voice-only greeting turn graded answered, no longer insufficient_profile.
    const voiceOnly = assessPersonaReplyStatus({
      workspaceId: "workspace_1",
      sessionId: "session_1",
      userMessageId: "message_1",
      resolvedRoleIds: ["role_1"],
      retrievedProfileBlockIds: [],
      questionOrMessage: "你好，好久不见",
      ambiguitySignals: [],
      missingProfileSignals: []
    });

    expect(clarification.decision).toMatchObject({
      status: "needs_clarification",
      reasonCode: "ambiguous_counterpart",
      clarificationSlot: "counterpart_role"
    });
    expect(voiceOnly.decision).toMatchObject({
      status: "answered",
      reasonCode: "ok_profile_context",
      profileBlockIds: []
    });
  });

  it("maps reply signals to every policy reason code deterministically", () => {
    const cases = [
      {
        expectedReasonCode: "ok_profile_context",
        retrievedProfileBlockIds: ["block_role"],
        ambiguitySignals: [],
        missingProfileSignals: []
      },
      {
        expectedReasonCode: "ambiguous_target_role",
        retrievedProfileBlockIds: ["block_role"],
        ambiguitySignals: ["target role is ambiguous"],
        missingProfileSignals: []
      },
      {
        expectedReasonCode: "ambiguous_counterpart",
        retrievedProfileBlockIds: ["block_role"],
        ambiguitySignals: ["counterpart role is ambiguous"],
        missingProfileSignals: []
      },
      {
        expectedReasonCode: "ambiguous_topic",
        retrievedProfileBlockIds: ["block_role"],
        ambiguitySignals: ["topic is ambiguous"],
        missingProfileSignals: []
      },
      {
        expectedReasonCode: "missing_role_profile",
        retrievedProfileBlockIds: [],
        ambiguitySignals: [],
        missingProfileSignals: ["role profile is missing"]
      },
      {
        expectedReasonCode: "missing_relationship_memory",
        retrievedProfileBlockIds: ["block_role"],
        ambiguitySignals: [],
        missingProfileSignals: ["relationship memory is missing"]
      },
      {
        expectedReasonCode: "missing_topic_memory",
        retrievedProfileBlockIds: ["block_role"],
        ambiguitySignals: [],
        missingProfileSignals: ["topic memory is missing"]
      },
      {
        expectedReasonCode: "policy_blocked_from_profile_use",
        retrievedProfileBlockIds: ["block_role"],
        ambiguitySignals: [],
        missingProfileSignals: ["policy blocked from profile use"]
      }
    ] as const;

    const reasonCodes = cases.map((testCase) => {
      const statusToolCall = assessPersonaReplyStatus(
        {
          workspaceId: "workspace_1",
          sessionId: "session_1",
          userMessageId: `message_${testCase.expectedReasonCode}`,
          resolvedRoleIds: ["role_1"],
          retrievedProfileBlockIds: [...testCase.retrievedProfileBlockIds],
          questionOrMessage: "Fixture message",
          ambiguitySignals: [...testCase.ambiguitySignals],
          missingProfileSignals: [...testCase.missingProfileSignals]
        },
        "model"
      );

      expect(statusToolCall.decision).toMatchObject({
        reasonCode: testCase.expectedReasonCode,
        signalSource: "model"
      });
      return statusToolCall.decision.reasonCode;
    });

    expect([...new Set(reasonCodes)].sort()).toEqual([...replyStatusReasonCodeSchema.options].sort());
  });

  it("requires status tool output before final reply provider input", () => {
    const statusToolCall = assessPersonaReplyStatus({
      workspaceId: "workspace_1",
      sessionId: "session_1",
      userMessageId: "message_1",
      resolvedRoleIds: ["role_1"],
      retrievedProfileBlockIds: ["block_1"],
      questionOrMessage: "How would they answer?",
      ambiguitySignals: [],
      missingProfileSignals: []
    });
    const finalInput = buildPersonaReplyGenerateInput({
      statusToolCall,
      profileBlocks: ["[ProfileBlock]\ncontent\n[/ProfileBlock]"],
      userMessage: "How would they answer?"
    });

    expect(finalInput).toEqual({
      lockedReplyStatus: "answered",
      profileBlocks: ["[ProfileBlock]\ncontent\n[/ProfileBlock]"],
      historyBlocks: [],
      userMessage: "How would they answer?"
    });
    expect(() =>
      buildPersonaReplyGenerateInput({
        profileBlocks: ["[ProfileBlock]\ncontent\n[/ProfileBlock]"],
        userMessage: "How would they answer?"
      })
    ).toThrow(/requires assess_persona_reply_status/);
  });

  it("rejects model-authored reply status from final provider output", () => {
    expect(parsePersonaChatFinalOutput({ messageText: "I can answer from the profile." })).toMatchObject({
      messageText: "I can answer from the profile."
    });
    expect(() =>
      parsePersonaChatFinalOutput({
        messageText: "I can answer from the profile.",
        replyStatus: "answered"
      })
    ).toThrow();
  });
});
