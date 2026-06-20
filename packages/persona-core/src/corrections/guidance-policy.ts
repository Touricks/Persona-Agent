export interface GuidanceAwareAnswer {
  summary: string;
  appliedGuidance: string[];
  boundaries: string[];
}

export function applyCorrectionGuidance<T extends GuidanceAwareAnswer>(
  answer: T,
  guidance: Array<{ structuredGuidance: string; status: "active" | "revoked" }>
): T {
  const activeGuidance = guidance.filter((item) => item.status === "active").map((item) => item.structuredGuidance);
  return {
    ...answer,
    appliedGuidance: [...answer.appliedGuidance, ...activeGuidance],
    boundaries: [...answer.boundaries, ...activeGuidance]
  };
}
