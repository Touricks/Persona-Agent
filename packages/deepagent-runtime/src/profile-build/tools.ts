// LangChain tool wrappers for the ProfileBuild extraction agent allowlist. Tools are constructed
// from `deepagent.profile_extraction_agent.v1` (dry-run verify + section-signal emit; the paginated
// read escape hatch is registered but deliberately outside the allowlist, ADR-012). The section is
// loop-pinned: both model-facing schemas require an echoed `section`, which every call validates
// against the pinned value and strips before contract parsing. No tool ever returns a backend id.
import {
  parseProfileSectionExtractionEmit,
  profileSectionVerifyDryrunInputSchema,
  type ProfileSection,
  type ProfileSectionExtractionEmit,
  type ProfileSectionVerifyDryrunResult
} from "@persona-memory/contracts";
import {
  getDeepAgentConfig,
  getProviderResponseSchema,
  getToolSurface,
  listToolSurfaces,
  type JsonSchemaObject,
  type SurfaceId,
  type ToolSurfaceEntry
} from "@persona-memory/ai";
import { ProfileBuildTraceBuffer } from "./trace-buffer";
import type { ProfileBuildAgentToolCall, ProfileSectionDryRunVerifier } from "./types";

export type ProfileBuildLangChainToolName = "verify_section_candidates_dryrun" | "emit_profile_section_signals";

export interface ProfileBuildLangChainToolCallResult {
  content: string;
  emit?: ProfileSectionExtractionEmit;
  dryRunResult?: ProfileSectionVerifyDryrunResult;
}

export interface ProfileBuildLangChainTool {
  name: ProfileBuildLangChainToolName;
  surfaceId: SurfaceId;
  surface: ToolSurfaceEntry;
  inputSchema: JsonSchemaObject;
  description: string;
  call(input: unknown): Promise<ProfileBuildLangChainToolCallResult>;
}

export interface ProfileBuildProviderToolSchema {
  type: "function";
  name: string;
  description: string;
  parameters: JsonSchemaObject;
  strict: true;
}

const configId = "deepagent.profile_extraction_agent.v1";

// Creates the ProfileBuild agent tools from the AI-registry config allowlist.
export function createProfileBuildLangChainTools(input: {
  section: ProfileSection;
  verifier: ProfileSectionDryRunVerifier;
  traceBuffer: ProfileBuildTraceBuffer;
}): readonly ProfileBuildLangChainTool[] {
  const config = getDeepAgentConfig(configId);
  const allowlist = config?.toolAllowlist ?? [];

  return allowlist.map((surfaceId) => createProfileBuildToolForSurface(surfaceId, input.section, input.verifier, input.traceBuffer));
}

// Converts registered tool wrappers into Responses-compatible function schemas.
export function createProfileBuildProviderToolSchemas(
  tools: readonly ProfileBuildLangChainTool[]
): readonly ProfileBuildProviderToolSchema[] {
  return tools.map((tool) => ({
    type: "function",
    name: tool.name,
    description: tool.description,
    parameters: tool.inputSchema,
    strict: true
  }));
}

// Appends a rejected trace row for model-requested tools outside the extraction allowlist.
export function appendRejectedUnknownProfileBuildToolCall(
  traceBuffer: ProfileBuildTraceBuffer,
  toolName: string,
  args: unknown,
  reason = `Tool is not in ${configId} toolAllowlist.`
): ProfileBuildAgentToolCall {
  const surface = listToolSurfaces().find((entry) => entry.toolName === toolName);
  return traceBuffer.append({
    toolName,
    toolKind: surface?.dbWritePermission === "workflow_control" ? "workflow_control" : "unknown",
    inputSummary: summarizeToolInput(args),
    outputSummary: { error: reason },
    status: "rejected"
  });
}

// Creates one concrete tool wrapper for a registered extraction surface id.
function createProfileBuildToolForSurface(
  surfaceId: SurfaceId,
  section: ProfileSection,
  verifier: ProfileSectionDryRunVerifier,
  traceBuffer: ProfileBuildTraceBuffer
): ProfileBuildLangChainTool {
  const surface = requireProfileBuildToolSurface(surfaceId);
  const inputSchema = requireInputJsonSchema(surface);
  const common = {
    surfaceId,
    surface,
    inputSchema,
    description: surface.description
  } satisfies Pick<ProfileBuildLangChainTool, "surfaceId" | "surface" | "inputSchema" | "description">;

  switch (surface.toolName) {
    case "verify_section_candidates_dryrun":
      return {
        ...common,
        name: "verify_section_candidates_dryrun",
        async call(input: unknown) {
          const stripped = requirePinnedSection(input, section, surface.toolName);
          const parsed = profileSectionVerifyDryrunInputSchema.parse(stripped);
          const result = await verifier.verifyDryRun({ section, candidates: parsed.candidates });
          traceBuffer.append({
            toolName: surface.toolName,
            toolKind: "extract_verify",
            inputSummary: { section, candidateCount: parsed.candidates.length },
            outputSummary: {
              section,
              acceptedCount: result.acceptedCount,
              rejectedCount: result.rejectedCount,
              rejectionReasons: summarizeRejectionReasons(result)
            },
            status: "succeeded"
          });
          return { content: JSON.stringify(result), dryRunResult: result };
        }
      };
    case "emit_profile_section_signals":
      return {
        ...common,
        name: "emit_profile_section_signals",
        async call(input: unknown) {
          const normalized = parseProfileSectionExtractionEmit(input, section);
          if (!normalized.ok) {
            throw new Error(normalized.message);
          }
          const emit = normalized.emit;
          const observationCount = (emit.signals ?? []).reduce((sum, signal) => sum + signal.observations.length, 0);
          traceBuffer.append({
            toolName: surface.toolName,
            toolKind: "extract_emit",
            inputSummary: {
              section,
              signalCount: emit.signals?.length ?? 0,
              observationCount,
              noEvidence: emit.noEvidence === true
            },
            outputSummary: { accepted: true, recordedSignalCount: emit.signals?.length ?? 0 },
            status: "succeeded"
          });
          return { content: JSON.stringify({ accepted: true, recordedSignalCount: emit.signals?.length ?? 0 }), emit };
        }
      };
    default:
      throw new Error(`Unsupported ProfileBuild LangChain tool surface '${surfaceId}'.`);
  }
}

// Verifies a tool surface can be exposed to the ProfileBuild extraction loop: registered, callable
// by profile_build_workflow, never workflow_control, and a policy/read runtime only (the config-
// scoped counterpart of the chat allowlist gate; the deterministic worker handler — not this loop —
// is the only legitimate caller of workflow_control surfaces).
function requireProfileBuildToolSurface(surfaceId: SurfaceId): ToolSurfaceEntry {
  const surface = getToolSurface(surfaceId);
  if (surface === undefined) {
    throw new Error(`ProfileBuild LangChain surface '${surfaceId}' is not registered.`);
  }
  if (!surface.allowedCallers.includes("profile_build_workflow")) {
    throw new Error(`ProfileBuild LangChain surface '${surfaceId}' is not callable by profile_build_workflow.`);
  }
  if (surface.dbWritePermission === "workflow_control") {
    throw new Error(`Workflow-control surface '${surfaceId}' cannot be used by the ProfileBuild extraction loop.`);
  }
  if (surface.runtime !== "policy_tool" && surface.runtime !== "read_tool") {
    throw new Error(`ProfileBuild LangChain surface '${surfaceId}' runtime '${surface.runtime}' is outside the extraction loop allowlist.`);
  }

  return surface;
}

// Validates the model-echoed section against the loop-pinned one and strips it from the payload.
function requirePinnedSection(input: unknown, section: ProfileSection, toolName: string): Record<string, unknown> {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new Error(`${toolName} input was not a JSON object.`);
  }
  const { section: echoedSection, ...rest } = input as Record<string, unknown>;
  if (echoedSection !== section) {
    throw new Error(`${toolName} echoed a section that does not match the loop-pinned '${section}'.`);
  }

  return rest;
}

// Resolves the JSON schema registered for a tool input.
function requireInputJsonSchema(surface: ToolSurfaceEntry): JsonSchemaObject {
  const schema = getProviderResponseSchema(surface.inputSchemaId);
  if (schema === undefined) {
    throw new Error(`Missing input schema '${surface.inputSchemaId}' for '${surface.surfaceId}'.`);
  }

  return schema.jsonSchema;
}

// Histograms dry-run rejection reasons for the trace row (never candidate text).
function summarizeRejectionReasons(result: ProfileSectionVerifyDryrunResult): Record<string, number> {
  const histogram: Record<string, number> = {};
  for (const item of result.results) {
    if (item.rejectionReason !== undefined) {
      histogram[item.rejectionReason] = (histogram[item.rejectionReason] ?? 0) + 1;
    }
  }

  return histogram;
}

// Summarizes model tool input without storing raw prompt-scale values.
function summarizeToolInput(input: unknown): Record<string, unknown> {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return { inputType: typeof input };
  }

  return Object.fromEntries(
    Object.entries(input).map(([key, value]) => [key, typeof value === "string" && value.length > 120 ? `${value.slice(0, 120)}...` : value])
  );
}
