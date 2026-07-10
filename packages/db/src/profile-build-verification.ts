// Pure, DB-free deterministic verification for Profile Build candidate observations (ADR-013).
// The authoritative persistence path (`profile-build-repository.ts`) and the in-loop dry-run tool
// share this exact function body so the two verification surfaces can never drift. Nothing here
// reads a PoolClient or touches Postgres; callers inject the run's messages, speaker bindings, and
// target roles. Verification level 0 is deterministic pointer repair: a quote that uniquely and
// exactly locates a build-scope message repairs a mis-transcribed messageId at zero model cost;
// ambiguous, multiple, or non-exact matches stay conservatively rejected (B3, roadmap §4).
import { createHash } from "node:crypto";
import {
  buildExtractionSourceIndexMap,
  qualifiedExtractionMessageId,
  type CandidateEvidencePointer,
  type CandidateObservation,
  type ProfileCandidateRejectionReason,
  type ProfileSection
} from "@persona-memory/contracts";

// One build-scope canonical message as read from source import rows (injected by the repository).
export interface ProfileExtractionCanonicalMessage {
  id: string;
  sourceDocumentId: string;
  sourceMessageId: string;
  orderIndex: number;
  sourceSpeakerLabel: string;
  text: string;
  sourceSpan: Record<string, unknown>;
  // ADR-003 A2 (E5): synthetic = persona-agent generated speech — context only, never evidence.
  origin: "human" | "synthetic";
  timestamp: Date | null;
}

// One confirmed speaker-to-role binding for a source document (injected by the repository).
export interface ProfileExtractionSpeakerBinding {
  sourceDocumentId: string;
  sourceSpeakerLabel: string;
  workspaceRoleId: string | null;
  workspaceRoleDisplayName: string | null;
  profileClass: "target" | "context" | "other" | null;
  action: string;
}

// One target role in scope for the build (injected by the repository).
export interface ProfileExtractionTargetRole {
  id: string;
  displayName: string;
  profileClass: "target";
}

// A verified evidence row ready for durable persistence (the repository owns the actual insert).
export interface CandidateEvidenceInsert {
  canonicalMessageId: string;
  evidenceRole: "support" | "counter";
  quote: string;
  quoteMatchStatus: "exact" | "normalized";
  sourceDocumentId: string;
  sourceMessageId: string;
  sourceSpan: Record<string, unknown>;
  speakerRoleId: string;
  timestamp: Date | null;
}

// Redaction-safe metadata for a rejected candidate's pointers: no raw quote leaves verification,
// only a length and a short quote hash so rejected rows can be replayed/analysed offline (ADR-013).
export interface RejectedPointerMeta {
  messageId: string;
  quoteLength: number;
  quoteHash: string;
}

// The full deterministic verdict for one candidate observation.
// `effectiveObservation` carries pointers with any repaired messageId rewritten to its qualified
// build-local form, so the repository derives dedupe/evidence/observation ids from the repaired value.
export interface CandidateVerificationDecision {
  evidence: CandidateEvidenceInsert[];
  effectiveObservation: CandidateObservation;
  rejectionReason?: ProfileCandidateRejectionReason;
  targetRoleId?: string;
  pointerRepaired?: boolean;
  rejectedPointerMeta?: RejectedPointerMeta[];
}

// The build-scope reads a verification context is derived from (no DB handle, no run identity needed).
export interface VerificationContextInput {
  messages: readonly ProfileExtractionCanonicalMessage[];
  sourceDocumentIds: readonly string[];
  speakerBindings: readonly ProfileExtractionSpeakerBinding[];
  targetRoles: readonly ProfileExtractionTargetRole[];
}

// Precomputed lookup maps shared by every candidate verified against one build scope.
export interface VerificationContext {
  allMessages: readonly ProfileExtractionCanonicalMessage[];
  bindingsBySpeaker: Map<string, ProfileExtractionSpeakerBinding>;
  messagesByMessageId: Map<string, ProfileExtractionCanonicalMessage[]>;
  sourceIndexByDocumentId: Map<string, number>;
  targetRoleByHint: Map<string, ProfileExtractionTargetRole | "ambiguous">;
  // Speaker/role labels stripped from a claim before the numeric red line so a bound label like
  // 「说话人 2」 is not mistaken for a quantitative assertion (pure-numeric labels are excluded here).
  numericGuardIgnoredLabels: readonly string[];
}

// One candidate handed to the stateless dry-run verifier.
export interface DryRunVerifyCandidate {
  targetRoleHint: string;
  section: ProfileSection;
  observation: CandidateObservation;
}

// Input for the stateless in-loop dry-run verifier: the full build-scope reads plus candidates.
export interface DryRunVerifyInput {
  messages: readonly ProfileExtractionCanonicalMessage[];
  sourceDocumentIds: readonly string[];
  speakerBindings: readonly ProfileExtractionSpeakerBinding[];
  targetRoles: readonly ProfileExtractionTargetRole[];
  candidates: readonly DryRunVerifyCandidate[];
}

// Per-candidate dry-run verdict returned to the model loop (no backend ids, matched evidence only).
export interface DryRunVerifyDecision {
  index: number;
  decision: "accept" | "reject";
  rejectionReason?: ProfileCandidateRejectionReason;
  pointerRepaired?: boolean;
  matchedEvidence: CandidateEvidenceInsert[];
}

// Chinese frequency tokens added in ADR-015 §3 so the red line also blocks Chinese frequency claims.
const chineseFrequencyTokens = ["每天", "每周", "每月", "每年", "每次", "总是", "从不", "一直", "永远", "绝不"];

// English frequency tokens (unchanged from the pre-extraction word list).
const englishFrequencyTokens = ["always", "never", "daily", "weekly", "monthly", "yearly", "every day", "every week", "every month", "every year"];

// Minimum contiguous overlap length (characters) that `redactNoEvidenceReason` treats as a verbatim
// quote leak. Chosen to match ADR-013 Spike D's shortest quote bucket boundary (≤8 chars): shorter
// runs are not reliably distinguishable from coincidental overlap, and schema + this guard are
// defence-in-depth rather than the sole redaction control.
const minVerbatimLeakLength = 8;

// Builds lookup maps used by deterministic verification rules.
// Messages are additionally indexed under the source-qualified id (src{N}:{sourceMessageId})
// that the extraction input feeds the model, so multi-source builds resolve echoed references
// even when bare source-local ids collide across the run's source documents.
export function buildVerificationContext(input: VerificationContextInput): VerificationContext {
  const sourceIndexByDocumentId = buildExtractionSourceIndexMap(input.sourceDocumentIds);
  const messagesByMessageId = new Map<string, ProfileExtractionCanonicalMessage[]>();
  for (const message of input.messages) {
    addMessageAlias(messagesByMessageId, message.sourceMessageId, message);
    addMessageAlias(messagesByMessageId, message.id, message);
    const sourceIndex = sourceIndexByDocumentId.get(message.sourceDocumentId);
    if (sourceIndex !== undefined) {
      addMessageAlias(messagesByMessageId, qualifiedExtractionMessageId(sourceIndex, message.sourceMessageId), message);
    }
  }

  const bindingsBySpeaker = new Map(
    input.speakerBindings.map((binding) => [`${binding.sourceDocumentId}:${normalizeForMatch(binding.sourceSpeakerLabel)}`, binding])
  );
  const targetRoleByHint = new Map<string, ProfileExtractionTargetRole | "ambiguous">();
  for (const role of input.targetRoles) {
    addTargetRoleHint(targetRoleByHint, role.id, role);
    addTargetRoleHint(targetRoleByHint, role.displayName, role);
  }

  return {
    allMessages: input.messages,
    bindingsBySpeaker,
    messagesByMessageId,
    sourceIndexByDocumentId,
    targetRoleByHint,
    numericGuardIgnoredLabels: buildNumericGuardIgnoredLabels(input)
  };
}

// Collects the speaker/role labels the numeric red line must strip from a claim before extracting
// numeric/frequency tokens: every binding's source speaker label, its non-null role display name, and
// every target role display name. Pure-numeric labels (digits/./% after whitespace removal) are
// excluded so a genuine quantitative claim whose text equals a label can never be masked.
function buildNumericGuardIgnoredLabels(input: VerificationContextInput): string[] {
  const labels = new Set<string>();
  for (const binding of input.speakerBindings) {
    labels.add(binding.sourceSpeakerLabel);
    if (binding.workspaceRoleDisplayName !== null) {
      labels.add(binding.workspaceRoleDisplayName);
    }
  }
  for (const role of input.targetRoles) {
    labels.add(role.displayName);
  }

  return [...labels].filter((label) => label.trim().length > 0 && !isPureNumericLabel(label));
}

// Adds a canonical message alias while preserving ambiguity.
function addMessageAlias(
  messagesByMessageId: Map<string, ProfileExtractionCanonicalMessage[]>,
  alias: string,
  message: ProfileExtractionCanonicalMessage
): void {
  const normalizedAlias = normalizeForMatch(alias);
  const existing = messagesByMessageId.get(normalizedAlias) ?? [];
  messagesByMessageId.set(normalizedAlias, [...existing, message]);
}

// Adds a target role hint and records ambiguous display names.
function addTargetRoleHint(
  targetRoleByHint: Map<string, ProfileExtractionTargetRole | "ambiguous">,
  hint: string,
  role: ProfileExtractionTargetRole
): void {
  const normalizedHint = normalizeForMatch(hint);
  const existing = targetRoleByHint.get(normalizedHint);
  if (existing === undefined || (existing !== "ambiguous" && existing.id === role.id)) {
    targetRoleByHint.set(normalizedHint, role);
    return;
  }

  targetRoleByHint.set(normalizedHint, "ambiguous");
}

// Verifies one candidate observation against source scope, binding, role, quote, and numeric guards.
// Verification level 0 (deterministic pointer repair) runs before the message-outside-scope verdict:
// a pointer whose messageId resolves to zero build-scope messages is repaired when its quote exactly
// and uniquely locates a single message. Repaired pointers are rewritten to their qualified id in
// `effectiveObservation` so downstream dedupe/evidence/observation ids derive from the repaired value.
export function verifyCandidateObservation(
  context: VerificationContext,
  targetRoleHint: string,
  section: ProfileSection,
  observation: CandidateObservation
): CandidateVerificationDecision {
  const targetRole = resolveTargetRole(context, targetRoleHint);
  if (targetRole === undefined) {
    return {
      evidence: [],
      effectiveObservation: observation,
      rejectionReason: "target_role_unresolved",
      rejectedPointerMeta: buildRejectedPointerMeta(observation.evidencePointers)
    };
  }

  const evidence: CandidateEvidenceInsert[] = [];
  const effectivePointers: CandidateEvidencePointer[] = [];
  let rejectionReason: ProfileCandidateRejectionReason | undefined;
  let pointerRepaired = false;

  for (const pointer of observation.evidencePointers) {
    let message = resolveCanonicalMessage(context, pointer.messageId);
    let effectiveMessageId = pointer.messageId;

    if (message === undefined) {
      const repaired = repairEvidencePointer(context, pointer);
      if (repaired === undefined) {
        effectivePointers.push(withMessageId(pointer, effectiveMessageId));
        rejectionReason ??= "message_outside_build_scope";
        continue;
      }
      message = repaired;
      effectiveMessageId = qualifiedMessageIdForMessage(context, repaired);
      pointerRepaired = true;
    }

    effectivePointers.push(withMessageId(pointer, effectiveMessageId));

    // ADR-003 A2 hard rule (E5): model-synthesized persona speech never grounds evidence for ANY
    // profile domain — before quote matching so a verbatim synthetic quote cannot slip through.
    if (message.origin === "synthetic") {
      rejectionReason ??= "synthetic_speech_excluded";
      continue;
    }

    const quoteMatchStatus = matchQuote(message.text, pointer.quote);
    if (quoteMatchStatus === undefined) {
      rejectionReason ??= "quote_mismatch";
      continue;
    }

    const binding = context.bindingsBySpeaker.get(`${message.sourceDocumentId}:${normalizeForMatch(message.sourceSpeakerLabel)}`);
    const roleDecision = verifySpeakerRoleForCandidate(binding, targetRole.id, section, observation.scopeHint?.counterpartSpeakerLabel);
    if (roleDecision !== undefined) {
      rejectionReason ??= roleDecision;
      continue;
    }

    if (binding?.workspaceRoleId === null || binding?.workspaceRoleId === undefined) {
      rejectionReason ??= "speaker_binding_missing";
      continue;
    }

    evidence.push({
      canonicalMessageId: message.id,
      evidenceRole: pointer.role ?? "support",
      quote: pointer.quote,
      quoteMatchStatus,
      sourceDocumentId: message.sourceDocumentId,
      sourceMessageId: message.sourceMessageId,
      sourceSpan: message.sourceSpan,
      speakerRoleId: binding.workspaceRoleId,
      timestamp: message.timestamp
    });
  }

  if (evidence.length === 0 && rejectionReason === undefined) {
    rejectionReason = "no_valid_evidence";
  }

  if (
    rejectionReason === undefined &&
    hasUnsupportedNumericOrFrequencyClaim(observation.claim, evidence.map((item) => item.quote), context.numericGuardIgnoredLabels)
  ) {
    rejectionReason = "unsupported_numeric_or_frequency_claim";
  }

  const effectiveObservation: CandidateObservation = { ...observation, evidencePointers: effectivePointers };

  return {
    evidence,
    effectiveObservation,
    targetRoleId: targetRole.id,
    ...(rejectionReason === undefined ? {} : { rejectionReason }),
    ...(pointerRepaired ? { pointerRepaired: true } : {}),
    ...(rejectionReason === undefined ? {} : { rejectedPointerMeta: buildRejectedPointerMeta(effectiveObservation.evidencePointers) })
  };
}

// Stateless dry-run verification for the in-loop policy tool: rebuilds the context every call,
// carries no cross-call dedupe state, touches no DB, and returns per-candidate accept/reject with
// the same function body as the authoritative path (parity is guaranteed by construction).
export function dryRunVerifyCandidates(input: DryRunVerifyInput): DryRunVerifyDecision[] {
  const context = buildVerificationContext({
    messages: input.messages,
    sourceDocumentIds: input.sourceDocumentIds,
    speakerBindings: input.speakerBindings,
    targetRoles: input.targetRoles
  });

  return input.candidates.map((candidate, index) => {
    const decision = verifyCandidateObservation(context, candidate.targetRoleHint, candidate.section, candidate.observation);
    const accepted = decision.rejectionReason === undefined && decision.targetRoleId !== undefined;
    return {
      index,
      decision: accepted ? "accept" : "reject",
      ...(decision.rejectionReason === undefined ? {} : { rejectionReason: decision.rejectionReason }),
      ...(decision.pointerRepaired ? { pointerRepaired: true } : {}),
      matchedEvidence: decision.evidence
    };
  });
}

// Redacts verbatim quote leaks from a model-authored noEvidenceReason before it is persisted.
// Strategy: a greedy left-to-right scan replaces every maximal run of >= `minVerbatimLeakLength`
// characters that is a contiguous substring of any scope message text with `[REDACTED]`, counting
// each replaced run. This catches echoed source text that the schema (which only bounds length)
// cannot, while leaving genuinely paraphrased/abstract reasons untouched (roadmap §4, ADR-015 §1.5).
export function redactNoEvidenceReason(
  reason: string,
  scopeMessages: readonly { text: string }[]
): { sanitized: string; redactedCount: number } {
  const scopeTexts = scopeMessages.map((message) => message.text).filter((text) => text.length >= minVerbatimLeakLength);
  const maxScopeTextLength = scopeTexts.reduce((longest, text) => Math.max(longest, text.length), 0);
  if (maxScopeTextLength < minVerbatimLeakLength) {
    return { sanitized: reason, redactedCount: 0 };
  }

  let sanitized = "";
  let redactedCount = 0;
  let index = 0;
  while (index < reason.length) {
    const matchedLength = longestLeakLengthAt(reason, index, scopeTexts, maxScopeTextLength);
    if (matchedLength >= minVerbatimLeakLength) {
      sanitized += "[REDACTED]";
      redactedCount += 1;
      index += matchedLength;
    } else {
      sanitized += reason[index];
      index += 1;
    }
  }

  return { sanitized, redactedCount };
}

// Finds the length of the longest reason substring starting at `index` that is a verbatim contiguous
// substring of some scope text and is at least the leak threshold, or 0 when no such run exists.
function longestLeakLengthAt(reason: string, index: number, scopeTexts: readonly string[], maxScopeTextLength: number): number {
  const maxLength = Math.min(reason.length - index, maxScopeTextLength);
  for (let length = maxLength; length >= minVerbatimLeakLength; length -= 1) {
    const window = reason.slice(index, index + length);
    if (scopeTexts.some((text) => text.includes(window))) {
      return length;
    }
  }

  return 0;
}

// Attempts deterministic pointer repair for a pointer whose messageId resolves to zero build-scope
// messages: returns the single message whose text exactly contains the quote, or undefined when the
// quote has multiple exact hits, zero exact hits, or only normalized hits (all stay rejected).
// A messageId with multiple hits (ambiguous) is never a repair case — only a true zero-hit miss is.
function repairEvidencePointer(context: VerificationContext, pointer: CandidateEvidencePointer): ProfileExtractionCanonicalMessage | undefined {
  const idMatches = context.messagesByMessageId.get(normalizeForMatch(pointer.messageId)) ?? [];
  if (idMatches.length !== 0) {
    return undefined;
  }

  const exactHits = context.allMessages.filter((message) => matchQuote(message.text, pointer.quote) === "exact");
  return exactHits.length === 1 ? exactHits[0] : undefined;
}

// Rewrites a repaired message to the qualified src{N}:{sourceMessageId} coordinate the model was fed,
// so the repaired pointer participates in downstream ids in the same qualified form as clean pointers.
function qualifiedMessageIdForMessage(context: VerificationContext, message: ProfileExtractionCanonicalMessage): string {
  const sourceIndex = context.sourceIndexByDocumentId.get(message.sourceDocumentId);
  return sourceIndex === undefined ? message.sourceMessageId : qualifiedExtractionMessageId(sourceIndex, message.sourceMessageId);
}

// Returns a copy of the pointer with its messageId replaced (repaired or unchanged).
function withMessageId(pointer: CandidateEvidencePointer, messageId: string): CandidateEvidencePointer {
  return { ...pointer, messageId };
}

// Builds redaction-safe rejected-pointer metadata (no raw quote text ever leaves verification).
function buildRejectedPointerMeta(pointers: readonly CandidateEvidencePointer[]): RejectedPointerMeta[] {
  return pointers.map((pointer) => ({
    messageId: pointer.messageId,
    quoteLength: pointer.quote.length,
    quoteHash: createHash("sha256").update(pointer.quote).digest("hex").slice(0, 16)
  }));
}

// Resolves a provider-authored target role hint to one selected target role.
function resolveTargetRole(context: VerificationContext, targetRoleHint: string): ProfileExtractionTargetRole | undefined {
  const resolved = context.targetRoleByHint.get(normalizeForMatch(targetRoleHint));
  return resolved === undefined || resolved === "ambiguous" ? undefined : resolved;
}

// Resolves message ids only inside the selected Profile Build source scope.
function resolveCanonicalMessage(context: VerificationContext, messageId: string): ProfileExtractionCanonicalMessage | undefined {
  const matches = context.messagesByMessageId.get(normalizeForMatch(messageId)) ?? [];
  return matches.length === 1 ? matches[0] : undefined;
}

// Applies role-class rules for source speaker evidence.
function verifySpeakerRoleForCandidate(
  binding: ProfileExtractionSpeakerBinding | undefined,
  targetRoleId: string,
  section: ProfileSection,
  counterpartSpeakerLabel: string | undefined
): ProfileCandidateRejectionReason | undefined {
  if (binding === undefined) {
    return "speaker_binding_missing";
  }

  if (binding.action === "other" || binding.profileClass === "other") {
    return "other_role_excluded";
  }

  if (binding.workspaceRoleId === null || binding.profileClass === null) {
    return "speaker_binding_missing";
  }

  if (binding.profileClass === "target") {
    // The build's own target speaks freely for its own profile. Another target role's speech is
    // admissible only as the relationship counterpart of a relationship_memory observation whose
    // accepted scope hint names it — the dual-target case where one target is the other's counterpart.
    if (binding.workspaceRoleId === targetRoleId) {
      return undefined;
    }

    return section === "relationship_memory" && matchesCounterpartLabel(binding, counterpartSpeakerLabel)
      ? undefined
      : "target_role_mismatch";
  }

  if (binding.profileClass === "context") {
    const counterpartMatches = section === "relationship_memory" && matchesCounterpartLabel(binding, counterpartSpeakerLabel);
    return counterpartMatches ? undefined : "context_role_only_counterpart";
  }

  return "speaker_binding_missing";
}

// Reports whether a binding is the relationship counterpart named by an accepted scope hint: the
// hint's `counterpartSpeakerLabel` normalizes to the binding's source speaker label or its role
// display name. An undefined hint never matches.
function matchesCounterpartLabel(binding: ProfileExtractionSpeakerBinding, counterpartSpeakerLabel: string | undefined): boolean {
  if (counterpartSpeakerLabel === undefined) {
    return false;
  }

  const normalizedCounterpart = normalizeForMatch(counterpartSpeakerLabel);
  return (
    normalizedCounterpart === normalizeForMatch(binding.sourceSpeakerLabel) ||
    normalizedCounterpart === normalizeForMatch(binding.workspaceRoleDisplayName ?? "")
  );
}

// Classifies a quote match without accepting hallucinated text.
export function matchQuote(messageText: string, quote: string): "exact" | "normalized" | undefined {
  if (messageText.includes(quote)) {
    return "exact";
  }

  return normalizeForMatch(messageText).includes(normalizeForMatch(quote)) ? "normalized" : undefined;
}

// Rejects unsupported quantitative/frequency claims unless the same signal is present in evidence text.
// Frequency tokens cover English plus the Chinese red-line additions from ADR-015 §3.
// `ignoredLabels` are speaker/role labels stripped from the claim before token extraction (whitespace
// insensitively), so a bound label like 「说话人 2」 written 「说话人2」 in a claim does not read as the
// number 2. Pure-numeric labels are never stripped, so a genuine quantitative claim still trips the line.
export function hasUnsupportedNumericOrFrequencyClaim(claim: string, quotes: string[], ignoredLabels: readonly string[] = []): boolean {
  const strippedClaim = stripIgnoredLabels(claim, ignoredLabels);
  const normalizedClaim = normalizeForMatch(strippedClaim);
  const normalizedEvidence = normalizeForMatch(quotes.join(" "));
  const numericTokens = strippedClaim.match(/\b\d+(?:\.\d+)?%?\b/g) ?? [];
  const frequencyTokens = [...englishFrequencyTokens, ...chineseFrequencyTokens].filter((token) => normalizedClaim.includes(token));
  const tokens = [...numericTokens, ...frequencyTokens];

  return tokens.some((token) => !normalizedEvidence.includes(normalizeForMatch(token)));
}

// Removes every occurrence of each ignored label from the claim, whitespace-insensitively, replacing
// each with a single space so adjacent digits are never glued into a spurious number. Pure-numeric and
// empty labels are skipped (a numeric label is a real quantity signal, not a name to strip).
function stripIgnoredLabels(claim: string, ignoredLabels: readonly string[]): string {
  let stripped = claim;
  for (const label of ignoredLabels) {
    if (isPureNumericLabel(label)) {
      continue;
    }

    stripped = stripped.replace(buildWhitespaceInsensitiveLabelPattern(label), " ");
  }

  return stripped;
}

// True when a label carries no strippable name signal: empty/whitespace-only, or only digits, decimal
// points, and percent signs once whitespace is removed. Stripping such a label would mask a real number.
function isPureNumericLabel(label: string): boolean {
  const whitespaceless = label.replace(/\s+/g, "");
  return whitespaceless.length === 0 || /^[\d.%]+$/.test(whitespaceless);
}

// Builds a global, case-insensitive pattern that matches a label with any (or no) whitespace between
// its non-whitespace characters, so 「说话人 2」 also strips 「说话人2」 and 「说话人  2」. Each character
// is regex-escaped and joined by `\s*`; the label's own whitespace is dropped rather than required.
function buildWhitespaceInsensitiveLabelPattern(label: string): RegExp {
  const source = [...label]
    .filter((char) => !/\s/.test(char))
    .map((char) => escapeRegExp(char))
    .join("\\s*");
  return new RegExp(source, "gi");
}

// Escapes the RegExp metacharacters in a single label character before it enters a whitespace pattern.
function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Normalizes free-form labels for deterministic matching.
export function normalizeForMatch(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}
