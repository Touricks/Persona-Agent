// Maps the closed set of Profile Build step names (incl. the five per-domain
// `extract_profile_patch:<section>` steps) to a `common:buildStep.<slug>` key slug.
// The raw step names contain ":" which is not usable in an i18next key path, so render
// sites look up the slug here and fall back to the contracts metadata label/description
// (step.label / step.description) for any step name not in this closed map.

export const profileBuildStepSlug: Record<string, string> = {
  prepare_build: "prepareBuild",
  extract_profile_patch: "extractProfilePatch",
  "extract_profile_patch:role_profile": "extractRoleProfile",
  "extract_profile_patch:dialogue_style": "extractDialogueStyle",
  "extract_profile_patch:decision_action": "extractDecisionAction",
  "extract_profile_patch:relationship_memory": "extractRelationshipMemory",
  "extract_profile_patch:topic_memory": "extractTopicMemory",
  verify_candidate_signals: "verifyCandidateSignals",
  merge_profile_patch: "mergeProfilePatch",
  save_persona_version: "savePersonaVersion",
  retention_cleanup: "retentionCleanup",
  write_trace: "writeTrace"
};
