// Shared types for the B5 ProfileBuild agentic extraction runtime. This module is a parallel
// implementation next to the Persona Chat loop (chat files stay untouched, §0 stance 5); the worker
// injects the deterministic dry-run verifier so this package never depends on @persona-memory/db.
import type {
  ProfileSection,
  ProfileSectionExtractionEmit,
  ProfileSectionVerifyDryrunCandidate,
  ProfileSectionVerifyDryrunResult
} from "@persona-memory/contracts";

export type ProfileBuildAgentStrategy = "fixed" | "langchain";

export type ProfileSectionAgentStopReason = "completed" | "empty" | "max_rounds" | "fallback";

// Trace metadata for one per-section agent run; the fixed channel writes the same shape with
// strategy "fixed" so Trace Console reads one vocabulary across both runtimes.
export interface ProfileSectionAgentRunSummary {
  strategy: ProfileBuildAgentStrategy;
  section: ProfileSection;
  rounds: number;
  stopReason: ProfileSectionAgentStopReason;
  fallbackReason?: string;
}

// The in-loop tool kinds; "workflow_control" and "unknown" mark rejected calls the model attempted
// outside the allowlist (the worker persists every row with DB toolKind "extract" and keeps this
// agent-level kind inside outputSummary).
export type ProfileBuildAgentToolKind = "extract_read" | "extract_verify" | "extract_emit" | "workflow_control" | "unknown";

export interface ProfileBuildAgentToolCall {
  seq: number;
  toolName: string;
  toolKind: ProfileBuildAgentToolKind;
  inputSummary: Record<string, unknown>;
  outputSummary: Record<string, unknown>;
  status: "succeeded" | "rejected" | "failed";
}

// Deterministic dry-run verifier injected by the worker (backed by the shared pure verify function
// body, ADR-013): candidates in, accept/reject + remediation guidance out, never any backend id.
export interface ProfileSectionDryRunVerifier {
  verifyDryRun(input: {
    section: ProfileSection;
    candidates: readonly ProfileSectionVerifyDryrunCandidate[];
  }): Promise<ProfileSectionVerifyDryrunResult>;
}

// Raw-sum provider token usage accumulated across the loop rounds (keys mirror the provider usage
// record so downstream eval token accounting reads one shape for both runtimes).
export interface ProfileBuildAgentTokenUsage {
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  input_tokens_details: { cached_tokens: number };
}

// Terminal outcome of one per-section agent run. Provider transport failures are thrown as typed
// errors instead (the worker maps them to failed_provider / fixed fallback).
export interface ProfileSectionAgentResult {
  emit?: ProfileSectionExtractionEmit;
  sectionStatus: "extracted" | "empty_no_evidence" | "failed_validation";
  run: ProfileSectionAgentRunSummary;
  toolCalls: ProfileBuildAgentToolCall[];
  invalidToolCallCount: number;
  tokenUsage: ProfileBuildAgentTokenUsage;
  latencyMs: number;
}

// Thrown when the function-calling capability probe fails before the loop starts; the worker
// degrades that section to the fixed single-call channel (summary strategy "fixed",
// fallbackReason "capability_probe_failed"), mirroring the chat fallback posture.
export class ProfileBuildCapabilityProbeError extends Error {
  // Creates the probe error that triggers the per-section fixed fallback.
  constructor(message: string) {
    super(message);
    this.name = "ProfileBuildCapabilityProbeError";
  }
}

// Thrown for mid-loop provider transport failures; the worker maps it to sectionStatus
// failed_provider through the same audit table as the fixed channel. The rows observed before the
// failure ride along so the persisted per-section trace keeps the partial loop history.
export class ProfileBuildAgentProviderError extends Error {
  readonly toolCalls: ProfileBuildAgentToolCall[];
  readonly rounds: number;
  readonly tokenUsage: ProfileBuildAgentTokenUsage;

  // Creates the provider transport error surfaced from the agent loop.
  constructor(message: string, context: { toolCalls: ProfileBuildAgentToolCall[]; rounds: number; tokenUsage: ProfileBuildAgentTokenUsage }) {
    super(message);
    this.name = "ProfileBuildAgentProviderError";
    this.toolCalls = context.toolCalls;
    this.rounds = context.rounds;
    this.tokenUsage = context.tokenUsage;
  }
}
