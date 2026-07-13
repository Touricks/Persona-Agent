// Registered DeepAgent config for the profile build workflow agent.
// B4 retirement: the old aggregate extraction prompt/schema/surface were deleted, so this
// legacy end-to-end workflow config is repointed onto the section-era extraction chain — the section prompt,
// the three per-section extraction surfaces (dry-run verify, section-signal emit, and the registered read
// escape hatch), and the section-signal emit input as its response schema. The live per-section fan-out
// runs through deepagent.profile_extraction_agent.v1; this config is kept only as a registrable shell.
import { SURFACE_VERSION, type DeepAgentConfigEntry } from "../types";

export const profileBuildWorkflowConfigV1: DeepAgentConfigEntry = {
  configId: "deepagent.profile_build_workflow.v1",
  agentName: "ProfileBuildWorkflowAgent",
  agentVersion: SURFACE_VERSION,
  modelRef: "TEXT_ENDPOINT_ID",
  systemPromptTemplateId: "prompt.profile.extract.section.v1",
  toolSurfaceIds: [
    "source.normalize.v1",
    "source.speaker_binding.readiness.v1",
    "role.participation.classify.v1",
    "profile.extract.verify.dryrun.v1",
    "profile.extract.section_signals.emit.v1",
    "profile.extract.messages.read.v1",
    "profile.merge.patch.v1",
    "persona.version.save.v1",
    "persona.head.update.v1",
    "workflow.trace.write.v1"
  ],
  responseSchemaId: "schema.profile.extract.section_signals.emit.input.v1",
  memoryBackendMode: "postgres_product_truth",
  checkpointMode: "trace_only"
};
