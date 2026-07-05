// Registered tool surfaces for the profile build workflow chain.
import type { ToolSurfaceEntry } from "../types";
import { policyTool, readTool, workflowTool } from "./factories";

// Callers permitted on the per-section extraction surfaces: the build workflow plus admin tooling.
const extractionCallers = ["profile_build_workflow", "admin"] as const;

export const profileBuildToolSurfaces = [
  workflowTool("source.normalize.v1", "normalize_conversation_source", "schema.source.normalize.input.v1", "schema.source.normalize.output.v1", "provider-surface.normalizeConversationSourceOutput", "redacted_payload"),
  workflowTool(
    "source.speaker_binding.readiness.v1",
    "bind_source_speakers",
    "schema.source.speaker_binding.readiness.input.v1",
    "schema.source.speaker_binding.readiness.output.v1",
    "provider-surface.bindingReadinessOutput",
    "metadata_only"
  ),
  workflowTool(
    "role.participation.classify.v1",
    "classify_role_participation",
    "schema.role.participation.classify.input.v1",
    "schema.role.participation.classify.output.v1",
    "provider-surface.roleClassResultOutput",
    "metadata_only"
  ),
  readTool(
    "profile.extract.messages.read.v1",
    "read_source_messages",
    "schema.profile.extract.messages.read.input.v1",
    "schema.profile.extract.messages.read.output.v1",
    "provider-surface.readSourceMessagesOutput",
    extractionCallers
  ),
  policyTool(
    "profile.extract.verify.dryrun.v1",
    "verify_section_candidates_dryrun",
    "schema.profile.extract.verify.dryrun.input.v1",
    "schema.profile.extract.verify.dryrun.output.v1",
    "@persona-memory/contracts.profileSectionVerifyDryrunInputSchema",
    extractionCallers,
    "none"
  ),
  policyTool(
    "profile.extract.section_signals.emit.v1",
    "emit_profile_section_signals",
    "schema.profile.extract.section_signals.emit.input.v1",
    "schema.profile.extract.section_signals.emit.output.v1",
    "@persona-memory/contracts.profileSectionExtractionEmitSchema",
    extractionCallers
  ),
  workflowTool(
    "profile.merge.patch.v1",
    "merge_profile_patch",
    "schema.profile.merge.patch.input.v1",
    "schema.profile.merge.patch.output.v1",
    "@persona-memory/contracts.profileMergePatchSchema",
    "redacted_payload",
    ["profile_build_workflow", "admin"],
    "prompt.profile.merge.patch.v1"
  ),
  workflowTool(
    "persona.version.save.v1",
    "save_persona_version",
    "schema.persona.version.save.input.v1",
    "schema.persona.version.save.output.v1",
    "@persona-memory/contracts.personaVersionCommitSchema",
    "metadata_only"
  ),
  workflowTool(
    "persona.head.update.v1",
    "update_persona_head",
    "schema.persona.head.update.input.v1",
    "schema.persona.head.update.output.v1",
    "@persona-memory/contracts.personaHeadSchema",
    "metadata_only"
  ),
  workflowTool(
    "workflow.trace.write.v1",
    "write_trace",
    "schema.workflow.trace.write.input.v1",
    "schema.workflow.trace.write.output.v1",
    "provider-surface.traceWriteResultOutput",
    "metadata_only"
  )
] as const satisfies readonly ToolSurfaceEntry[];
