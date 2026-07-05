// Unit tests for the B5 ProfileBuild agent loop: allowlist construction, dry-run feedback-and-repair
// closure, empty exit, bounded rounds, unknown/workflow-control tool rejection, zod-rejection caps,
// and provider/capability error typing. Only the model and the dry-run verifier are faked (true
// boundaries); tools resolve from the real AI registry.
import { AIMessage } from "@langchain/core/messages";
import { expect, test } from "vitest";
import type { ProfileSectionVerifyDryrunCandidate, ProfileSectionVerifyDryrunResult } from "@persona-memory/contracts";
import { runProfileSectionAgent, type ProfileBuildLangChainModel } from "./agent";
import { createProfileBuildLangChainTools, createProfileBuildProviderToolSchemas } from "./tools";
import { ProfileBuildTraceBuffer } from "./trace-buffer";
import {
  ProfileBuildAgentProviderError,
  ProfileBuildCapabilityProbeError,
  type ProfileSectionDryRunVerifier
} from "./types";
import {
  fixtureCorrectedPointerCandidate,
  fixtureNoEvidenceReason,
  fixtureObservationsBySection,
  fixturePayloadText,
  fixtureWrongPointerCandidate
} from "./__fixtures__/profile-build-agent-fixtures";

interface InvokeRecord {
  toolChoice: string;
  maxOutputTokens: number;
}

// Creates a scripted fake model returning queued AIMessages and recording invoke options.
function createScriptedModel(script: AIMessage[]): { model: ProfileBuildLangChainModel; invokes: InvokeRecord[] } {
  let index = 0;
  const invokes: InvokeRecord[] = [];
  const model: ProfileBuildLangChainModel = {
    ensureFunctionCallingAvailable: async () => {},
    invoke: async (_messages, options) => {
      invokes.push({ toolChoice: options.tool_choice, maxOutputTokens: options.maxOutputTokens });
      return script[index++] ?? noToolCall();
    }
  };

  return { model, invokes };
}

// Builds an AIMessage carrying one tool call.
function toolCall(name: string, args: Record<string, unknown>): AIMessage {
  return new AIMessage({ content: "", tool_calls: [{ name, args, id: `call_${name}_${Math.floor(Math.random() * 1e6)}`, type: "tool_call" }] });
}

// Builds an AIMessage with no tool calls.
function noToolCall(): AIMessage {
  return new AIMessage({ content: "continue" });
}

// Creates a scripted dry-run verifier: wrong messageIds are rejected with remediation guidance.
function createScriptedVerifier(): { verifier: ProfileSectionDryRunVerifier; calls: Array<readonly ProfileSectionVerifyDryrunCandidate[]> } {
  const calls: Array<readonly ProfileSectionVerifyDryrunCandidate[]> = [];
  const verifier: ProfileSectionDryRunVerifier = {
    verifyDryRun: async ({ candidates }) => {
      calls.push(candidates);
      const results: ProfileSectionVerifyDryrunResult["results"] = candidates.map((candidate, candidateIndex) => {
        const badPointer = candidate.evidencePointers.some((pointer) => pointer.messageId === "src1:m99");
        if (badPointer) {
          return {
            candidateIndex,
            decision: "reject",
            rejectionReason: "message_outside_build_scope",
            remediationHint: "该引文在 build 范围内唯一存在于 src1:m3，请把 messageId 改为逐字回抄的正确值。",
            modelFixable: true
          };
        }
        return { candidateIndex, decision: "accept" };
      });
      const rejectedCount = results.filter((item) => item.decision === "reject").length;
      return { results, acceptedCount: results.length - rejectedCount, rejectedCount };
    }
  };

  return { verifier, calls };
}

// Builds a valid emit tool-call args body for one section.
function emitArgs(section: string, extras: Record<string, unknown>): Record<string, unknown> {
  return { section, ...extras };
}

test("loop tool set equals the config allowlist and contains zero write tools", () => {
  const { verifier } = createScriptedVerifier();
  const tools = createProfileBuildLangChainTools({ section: "role_profile", verifier, traceBuffer: new ProfileBuildTraceBuffer() });
  expect(tools.map((tool) => tool.name)).toEqual(["verify_section_candidates_dryrun", "emit_profile_section_signals"]);
  const schemas = createProfileBuildProviderToolSchemas(tools);
  expect(schemas.every((schema) => schema.strict)).toBe(true);
  for (const forbidden of ["save_persona_version", "persona_head_update", "write_trace", "merge_profile_patch"]) {
    expect(tools.some((tool) => (tool.name as string) === forbidden)).toBe(false);
  }
});

test("dry-run then emit completes a section with the loop-pinned section injected", async () => {
  const observation = fixtureObservationsBySection.role_profile;
  const { verifier, calls } = createScriptedVerifier();
  const { model, invokes } = createScriptedModel([
    toolCall("verify_section_candidates_dryrun", {
      section: "role_profile",
      candidates: [{ targetRoleHint: "老王", ...observation }]
    }),
    toolCall("emit_profile_section_signals", emitArgs("role_profile", { signals: [{ targetRoleHint: "老王", observations: [observation] }] }))
  ]);

  const result = await runProfileSectionAgent({
    model,
    verifier,
    section: "role_profile",
    payloadText: fixturePayloadText,
    sectionGuidance: "Section = role_profile (核心画像).",
    maxToolRounds: 8
  });

  expect(result.sectionStatus).toBe("extracted");
  expect(result.emit?.signals?.[0]?.targetRoleHint).toBe("老王");
  expect(result.run).toMatchObject({ strategy: "langchain", section: "role_profile", rounds: 2, stopReason: "completed" });
  expect(result.run.fallbackReason).toBeUndefined();
  expect(result.toolCalls.map((row) => [row.seq, row.toolKind, row.status])).toEqual([
    [1, "extract_verify", "succeeded"],
    [2, "extract_emit", "succeeded"]
  ]);
  expect(calls).toHaveLength(1);
  expect(invokes[0]?.toolChoice).toBe("auto");
  expect(invokes[0]?.maxOutputTokens).toBe(4096);
});

test("dry-run rejection feedback closes the repair loop: corrected pointer is emitted", async () => {
  const { verifier, calls } = createScriptedVerifier();
  const { model } = createScriptedModel([
    toolCall("verify_section_candidates_dryrun", { section: "decision_action", candidates: [fixtureWrongPointerCandidate] }),
    toolCall("verify_section_candidates_dryrun", { section: "decision_action", candidates: [fixtureCorrectedPointerCandidate] }),
    toolCall(
      "emit_profile_section_signals",
      emitArgs("decision_action", {
        signals: [
          {
            targetRoleHint: fixtureCorrectedPointerCandidate.targetRoleHint,
            observations: [{ claim: fixtureCorrectedPointerCandidate.claim, evidencePointers: fixtureCorrectedPointerCandidate.evidencePointers }]
          }
        ]
      })
    )
  ]);

  const result = await runProfileSectionAgent({
    model,
    verifier,
    section: "decision_action",
    payloadText: fixturePayloadText,
    sectionGuidance: "Section = decision_action (决策与行动).",
    maxToolRounds: 8
  });

  expect(result.sectionStatus).toBe("extracted");
  expect(calls).toHaveLength(2);
  expect(calls[0]?.[0]?.evidencePointers[0]?.messageId).toBe("src1:m99");
  expect(calls[1]?.[0]?.evidencePointers[0]?.messageId).toBe("src1:m3");
  expect(result.emit?.signals?.[0]?.observations[0]?.evidencePointers[0]?.messageId).toBe("src1:m3");
  expect(result.run.stopReason).toBe("completed");
});

test("noEvidence emit is the empty exit, not a failure", async () => {
  const { verifier } = createScriptedVerifier();
  const { model } = createScriptedModel([
    toolCall("emit_profile_section_signals", emitArgs("dialogue_style", { noEvidence: true, noEvidenceReason: fixtureNoEvidenceReason }))
  ]);

  const result = await runProfileSectionAgent({
    model,
    verifier,
    section: "dialogue_style",
    payloadText: fixturePayloadText,
    sectionGuidance: "Section = dialogue_style (表达风格).",
    maxToolRounds: 8
  });

  expect(result.sectionStatus).toBe("empty_no_evidence");
  expect(result.emit?.noEvidence).toBe(true);
  expect(result.run).toMatchObject({ stopReason: "empty", rounds: 1 });
});

test("a model that never emits is force-stopped at maxToolRounds with the terminal tool_choice", async () => {
  const { verifier } = createScriptedVerifier();
  const { model, invokes } = createScriptedModel([]);

  const result = await runProfileSectionAgent({
    model,
    verifier,
    section: "topic_memory",
    payloadText: fixturePayloadText,
    sectionGuidance: "Section = topic_memory (话题记忆).",
    maxToolRounds: 3
  });

  expect(result.sectionStatus).toBe("failed_validation");
  expect(result.run).toMatchObject({ stopReason: "max_rounds", rounds: 3, fallbackReason: "max_rounds_without_valid_emit" });
  expect(invokes).toHaveLength(3);
  expect(invokes[2]?.toolChoice).toBe("emit_profile_section_signals");
  expect(invokes[2]?.maxOutputTokens).toBe(8192);
});

test("workflow-control tool calls are rejected with trace rows and cap out to failed_validation", async () => {
  const { verifier } = createScriptedVerifier();
  const { model } = createScriptedModel([
    toolCall("save_persona_version", { workspaceId: "ws" }),
    toolCall("save_persona_version", { workspaceId: "ws" }),
    toolCall("save_persona_version", { workspaceId: "ws" })
  ]);

  const result = await runProfileSectionAgent({
    model,
    verifier,
    section: "role_profile",
    payloadText: fixturePayloadText,
    sectionGuidance: "Section = role_profile (核心画像).",
    maxToolRounds: 8
  });

  expect(result.sectionStatus).toBe("failed_validation");
  expect(result.run.stopReason).toBe("fallback");
  expect(result.run.fallbackReason).toBe("unknown_tool:save_persona_version");
  const rejectedRows = result.toolCalls.filter((row) => row.status === "rejected");
  expect(rejectedRows).toHaveLength(3);
  expect(rejectedRows.every((row) => row.toolKind === "workflow_control")).toBe(true);
});

test("zod-rejected emits accumulate feedback and cap out after more than two rejections", async () => {
  const { verifier } = createScriptedVerifier();
  const badEmit = () => toolCall("emit_profile_section_signals", emitArgs("relationship_memory", { signals: [], noEvidence: true }));
  const { model } = createScriptedModel([badEmit(), badEmit(), badEmit()]);

  const result = await runProfileSectionAgent({
    model,
    verifier,
    section: "relationship_memory",
    payloadText: fixturePayloadText,
    sectionGuidance: "Section = relationship_memory (关系记忆).",
    maxToolRounds: 8
  });

  expect(result.sectionStatus).toBe("failed_validation");
  expect(result.run.fallbackReason).toBe("tool_input_rejected:emit_profile_section_signals");
  expect(result.invalidToolCallCount).toBe(3);
  const rejected = result.toolCalls.filter((row) => row.status === "rejected");
  expect(rejected).toHaveLength(3);
});

test("capability probe failure throws the typed error that triggers the fixed fallback", async () => {
  const { verifier } = createScriptedVerifier();
  const model: ProfileBuildLangChainModel = {
    ensureFunctionCallingAvailable: async () => {
      throw new Error("no function_call support");
    },
    invoke: async () => noToolCall()
  };

  await expect(
    runProfileSectionAgent({
      model,
      verifier,
      section: "role_profile",
      payloadText: fixturePayloadText,
      sectionGuidance: "Section = role_profile (核心画像).",
      maxToolRounds: 8
    })
  ).rejects.toBeInstanceOf(ProfileBuildCapabilityProbeError);
});

test("mid-loop provider transport failure throws the typed provider error", async () => {
  const { verifier } = createScriptedVerifier();
  const model: ProfileBuildLangChainModel = {
    ensureFunctionCallingAvailable: async () => {},
    invoke: async () => {
      throw new Error("HTTP 429 rate limited");
    }
  };

  await expect(
    runProfileSectionAgent({
      model,
      verifier,
      section: "role_profile",
      payloadText: fixturePayloadText,
      sectionGuidance: "Section = role_profile (核心画像).",
      maxToolRounds: 8
    })
  ).rejects.toBeInstanceOf(ProfileBuildAgentProviderError);
});

test("emit for a different section than the loop pinned is rejected as tool input", async () => {
  const observation = fixtureObservationsBySection.topic_memory;
  const { verifier } = createScriptedVerifier();
  const { model } = createScriptedModel([
    toolCall("emit_profile_section_signals", emitArgs("role_profile", { signals: [{ targetRoleHint: "老王", observations: [observation] }] })),
    toolCall("emit_profile_section_signals", emitArgs("topic_memory", { signals: [{ targetRoleHint: "老王", observations: [observation] }] }))
  ]);

  const result = await runProfileSectionAgent({
    model,
    verifier,
    section: "topic_memory",
    payloadText: fixturePayloadText,
    sectionGuidance: "Section = topic_memory (话题记忆).",
    maxToolRounds: 8
  });

  expect(result.sectionStatus).toBe("extracted");
  expect(result.invalidToolCallCount).toBe(1);
  expect(result.toolCalls.filter((row) => row.status === "rejected")).toHaveLength(1);
});

test("all five sections emit their fixture observation through the loop", async () => {
  for (const [section, observation] of Object.entries(fixtureObservationsBySection)) {
    const { verifier } = createScriptedVerifier();
    const { model } = createScriptedModel([
      toolCall("emit_profile_section_signals", emitArgs(section, { signals: [{ targetRoleHint: "老王", observations: [observation] }] }))
    ]);
    const result = await runProfileSectionAgent({
      model,
      verifier,
      section: section as never,
      payloadText: fixturePayloadText,
      sectionGuidance: `Section = ${section}.`,
      maxToolRounds: 8
    });
    expect(result.sectionStatus).toBe("extracted");
    expect(result.run.section).toBe(section);
  }
});
