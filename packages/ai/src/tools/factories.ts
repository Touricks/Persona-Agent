// Tool surface entry factories fixing permission and redaction posture per runtime kind.
import { POLICY_VERSION, SURFACE_VERSION, type CallerContext, type DbWritePermission, type RedactionPolicy, type SurfaceId, type ToolSurfaceEntry } from "../types";

// Creates a workflow-control tool entry with controlled write permission.
export function workflowTool(
  surfaceId: SurfaceId,
  toolName: string,
  inputSchemaId: string,
  outputSchemaId: string,
  runtimeParserRef: string,
  redactionPolicy: RedactionPolicy,
  allowedCallers: readonly CallerContext[] = ["profile_build_workflow", "admin"],
  promptTemplateId?: string
): ToolSurfaceEntry {
  return {
    surfaceId,
    runtime: "workflow_tool",
    toolName,
    description: surfaceDescription(surfaceId, toolName),
    toolVersion: SURFACE_VERSION,
    inputSchemaId,
    outputSchemaId,
    policyVersion: POLICY_VERSION,
    ...(promptTemplateId === undefined ? {} : { promptTemplateId }),
    runtimeParserRef,
    allowedCallers,
    dbWritePermission: "workflow_control",
    redactionPolicy
  };
}

// Creates a provider-backed tool entry that writes only trace metadata.
export function providerTool(
  surfaceId: SurfaceId,
  toolName: string,
  inputSchemaId: string,
  outputSchemaId: string,
  runtimeParserRef: string,
  promptTemplateId: string,
  allowedCallers: readonly CallerContext[] = ["profile_build_workflow", "admin"]
): ToolSurfaceEntry {
  return {
    surfaceId,
    runtime: "provider",
    toolName,
    description: surfaceDescription(surfaceId, toolName),
    toolVersion: SURFACE_VERSION,
    inputSchemaId,
    outputSchemaId,
    policyVersion: POLICY_VERSION,
    promptTemplateId,
    runtimeParserRef,
    allowedCallers,
    dbWritePermission: "trace_only",
    redactionPolicy: "redacted_payload"
  };
}

// Creates a read-only profile tool entry; callers default to Persona Chat but may be overridden
// (e.g. the ProfileBuild extraction escape-hatch read is scoped to profile_build_workflow).
export function readTool(
  surfaceId: SurfaceId,
  toolName: string,
  inputSchemaId: string,
  outputSchemaId: string,
  runtimeParserRef: string,
  allowedCallers: readonly CallerContext[] = ["persona_chat", "admin"]
): ToolSurfaceEntry {
  return {
    surfaceId,
    runtime: "read_tool",
    toolName,
    description: surfaceDescription(surfaceId, toolName),
    toolVersion: SURFACE_VERSION,
    inputSchemaId,
    outputSchemaId,
    policyVersion: POLICY_VERSION,
    runtimeParserRef,
    allowedCallers,
    dbWritePermission: "none",
    redactionPolicy: "metadata_only"
  };
}

// Creates a policy tool entry; callers default to Persona Chat and writes default to trace_only, but
// both may be overridden (the ProfileBuild dry-run verifier is a policy tool with dbWritePermission none).
export function policyTool(
  surfaceId: SurfaceId,
  toolName: string,
  inputSchemaId: string,
  outputSchemaId: string,
  runtimeParserRef: string,
  allowedCallers: readonly CallerContext[] = ["persona_chat", "admin"],
  dbWritePermission: DbWritePermission = "trace_only"
): ToolSurfaceEntry {
  return {
    surfaceId,
    runtime: "policy_tool",
    toolName,
    description: surfaceDescription(surfaceId, toolName),
    toolVersion: SURFACE_VERSION,
    inputSchemaId,
    outputSchemaId,
    policyVersion: POLICY_VERSION,
    runtimeParserRef,
    allowedCallers,
    dbWritePermission,
    redactionPolicy: "metadata_only"
  };
}

// Provides repository-owned model-facing descriptions for registered surfaces.
function surfaceDescription(surfaceId: SurfaceId, toolName: string): string {
  switch (surfaceId) {
    case "profile.read.workspace_roles.v1":
      return "List target and context roles in the workspace so Persona Chat can resolve named people and counterpart role ids before deeper reads.";
    case "profile.read.role_block.v1":
      return "Read one target-owned role profile section by roleId, section, and optional commit id; use this for core persona, dialogue style, or decision/action context.";
    case "profile.read.relationship_block.v1":
      return "Read target-owned relationship memory for a registered counterpart role; use only after resolving the counterpart role id from workspace roles.";
    case "profile.read.topic_block.v1":
      return "Search target-owned topic memory by concise topicHint, including Chinese topic phrases that appear in the user's message.";
    case "persona.chat_history.read.v1":
      return "Read older same-session chat history before a message cursor when injected recent turns are insufficient.";
    case "persona.reply_signals.emit.v1":
      return "Emit bounded ambiguitySignals, missingProfileSignals, and topicHint for the policy-owned reply-status decision; this tool does not decide status.";
    case "profile.extract.messages.read.v1":
      return "Read a bounded page of in-scope canonical build messages by cursor. Blueprint escape hatch only: it is registered but kept out of the P0 extraction allowlist because ADR-012 injects the whole canonical payload up front; if enabled later, pagination must never narrow the verification scope.";
    case "profile.extract.verify.dryrun.v1":
      return "Dry-run the deterministic verifier over up to 30 draft section candidates and return per-candidate accept or reject with rejectionReason and a remediation hint; it writes nothing and never returns backend ids. Dry-run acceptance is not a final guarantee: the authoritative end-of-run verify also applies cross-candidate dedup and trace persistence, so a dry-run-accepted candidate can still be dropped. Fixable rejections (quote_mismatch, message_outside_build_scope, no_valid_evidence, unsupported_numeric_or_frequency_claim) mean fix or replace the evidence and retry. Binding/role rejections (speaker_binding_missing, other_role_excluded, context_role_only_counterpart, target_role_not_target, target_role_unresolved, target_role_mismatch) are hard rules: swap evidence or drop the pointer instead of retrying the same one.";
    case "profile.extract.section_signals.emit.v1":
      return "Emit the profile section signals for the current section: either a non-empty signals array (each carrying a targetRoleHint and observations with claims plus verbatim evidence pointers) XOR a noEvidence declaration with a concrete noEvidenceReason, never both. This tool records candidates for downstream deterministic verification and does not accept, merge, or persist them.";
    default:
      return `${toolName} surface for ${surfaceId}.`;
  }
}
