// Rejection-reason semantics and the model-facing remediation guidance table for the ProfileBuild
// extraction loop. The enum order and names mirror @persona-memory/contracts
// profileCandidateRejectionReasonSchema (packages/contracts/src/profile-build.ts); packages/ai has no
// runtime dependency on contracts, so this is a local literal union kept aligned by the registry test.

// Ordered rejection-reason enum, kept name-for-name aligned with the contracts zod enum.
export const profileCandidateRejectionReasons = [
  "target_role_unresolved",
  "target_role_not_target",
  "target_role_mismatch",
  "message_outside_build_scope",
  "quote_mismatch",
  "speaker_binding_missing",
  "other_role_excluded",
  "context_role_only_counterpart",
  "unsupported_numeric_or_frequency_claim",
  "synthetic_speech_excluded",
  "no_valid_evidence"
] as const;
export type ProfileCandidateRejectionReason = (typeof profileCandidateRejectionReasons)[number];

// One remediation-guidance row per rejection reason: what the reason means, how the model commonly
// misreads it, the concrete corrective action, and whether the model can plausibly fix it in-loop.
export type RejectionRemediationRow = Readonly<{
  definition: string;
  commonMisread: string;
  remediation: string;
  modelFixable: boolean;
}>;

// Model-facing remediation table surfaced through the dry-run verify tool description (ADR-013 §5).
// modelFixable=false rows are hard binding/role rules: retrying the same pointer only burns tool
// rounds, so the guidance is to swap evidence or drop the pointer rather than re-submit it.
export const rejectionRemediationTable: Readonly<Record<ProfileCandidateRejectionReason, RejectionRemediationRow>> = {
  quote_mismatch: {
    definition: "The quote could not be matched verbatim against any message inside the build scope.",
    commonMisread: "Assuming a paraphrase or lightly edited quote is close enough to pass.",
    remediation: "Copy the exact substring from the cited message, or cite a different message whose text supports the claim.",
    modelFixable: true
  },
  message_outside_build_scope: {
    definition: "The cited messageId is not part of the messages in this build scope.",
    commonMisread: "Citing a messageId remembered from an earlier section or a different source document.",
    remediation: "Re-cite a messageId that appears in the provided build-scope payload, or drop the pointer.",
    modelFixable: true
  },
  no_valid_evidence: {
    definition: "The observation carried no evidence pointer that survived verification.",
    commonMisread: "Emitting a claim with weak, missing, or self-inconsistent evidence pointers.",
    remediation: "Add or replace evidence with at least one in-scope, verbatim-quoted pointer, or emit noEvidence with a concrete reason.",
    modelFixable: true
  },
  unsupported_numeric_or_frequency_claim: {
    definition: "A numeric, quantity, or frequency claim is not backed by the quoted evidence.",
    commonMisread: "Inferring counts, rates, or 'always/never' framing that the quote does not literally state.",
    remediation: "Restate the claim to match what the evidence literally says, or cite evidence that states the number or frequency.",
    modelFixable: true
  },
  speaker_binding_missing: {
    definition: "The cited message has no resolved speaker binding, so authorship cannot be attributed.",
    commonMisread: "Treating an unbound speaker as if it were the target role.",
    remediation: "Hard binding rule: choose evidence from a message with a bound speaker, or drop this pointer.",
    modelFixable: false
  },
  other_role_excluded: {
    definition: "The evidence speaker is a role that is excluded from this build.",
    commonMisread: "Using an excluded participant's utterance as target evidence.",
    remediation: "Hard binding rule: replace with evidence spoken by an included role, or drop this pointer.",
    modelFixable: false
  },
  context_role_only_counterpart: {
    definition: "The speaker is a context-only counterpart role, valid as counterpart context but not as target authorship.",
    commonMisread: "Attributing the counterpart's words to the target persona.",
    remediation: "Hard role rule: cite target-authored evidence, or keep the utterance only as counter/context and drop it as target evidence.",
    modelFixable: false
  },
  target_role_not_target: {
    definition: "The resolved role for the evidence is a valid role but not the target being built.",
    commonMisread: "Confusing a nearby participant with the intended target role.",
    remediation: "Hard role rule: cite evidence authored by the actual target role, or drop this pointer.",
    modelFixable: false
  },
  target_role_unresolved: {
    definition: "The targetRoleHint could not be resolved to a registered role in this workspace.",
    commonMisread: "Inventing or guessing a target role label not present in the build scope.",
    remediation: "Hard role rule: use a targetRoleHint that resolves to a registered role, or drop the observation.",
    modelFixable: false
  },
  target_role_mismatch: {
    definition: "The targetRoleHint resolves to a different role than the evidence speaker implies.",
    commonMisread: "Keeping a targetRoleHint that disagrees with who actually spoke the cited quote.",
    remediation: "Hard role rule: align the targetRoleHint with the evidence speaker, or cite evidence for the stated target.",
    modelFixable: false
  },
  synthetic_speech_excluded: {
    definition: "The cited evidence is persona-synthesized speech, which counts only as conversational context and never as domain-fact evidence (ADR-003 Addendum A2).",
    commonMisread: "Treating the persona's own generated utterance as if it were a factual observation about the target.",
    remediation: "Hard evidence rule: cite a real source-authored message instead, or drop this pointer; rewriting the candidate cannot make synthetic speech count as evidence.",
    modelFixable: false
  }
};
