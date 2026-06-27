export interface ValidateIdentityFactEvidenceInput {
  assertionEvidenceRefIds: string[];
  confirmationEvidenceRefIds?: string[];
  source?: {
    type?: string;
  };
}

export interface IdentityFactEvidenceViolation {
  code: "missing_assertion_evidence" | "confirmation_metadata_is_not_assertion_evidence";
  message: string;
}

export interface IdentityFactEvidenceResult {
  ok: boolean;
  violations: IdentityFactEvidenceViolation[];
}

export function validateIdentityFactEvidence(input: ValidateIdentityFactEvidenceInput): IdentityFactEvidenceResult {
  const violations: IdentityFactEvidenceViolation[] = [];

  if (input.assertionEvidenceRefIds.length === 0) {
    violations.push({
      code: "missing_assertion_evidence",
      message: "IdentityFact requires at least one source-backed assertion evidence reference."
    });
  }

  if (input.source?.type === "user_confirmed") {
    violations.push({
      code: "confirmation_metadata_is_not_assertion_evidence",
      message: "User confirmation can bind a speaker to a person, but it cannot create an IdentityFact source."
    });
  }

  return {
    ok: violations.length === 0,
    violations
  };
}
