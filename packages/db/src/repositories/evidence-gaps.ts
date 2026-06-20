import type { BrandedId, EvidenceGap, RecordEvidenceGapInput } from "@persona-agent/contracts";
import { createId } from "@persona-agent/contracts";

export interface EvidenceGapRepository {
  recordGap(input: RecordEvidenceGapInput): Promise<EvidenceGap>;
  listForWorkspace(workspaceId: BrandedId<"ws">): Promise<EvidenceGap[]>;
}

export class InMemoryEvidenceGapRepository implements EvidenceGapRepository {
  private readonly gapsByWorkspace = new Map<BrandedId<"ws">, EvidenceGap[]>();

  async recordGap(input: RecordEvidenceGapInput): Promise<EvidenceGap> {
    const now = new Date().toISOString();
    const current = this.gapsByWorkspace.get(input.workspaceId) ?? [];
    const similarQuestionCount =
      current.filter((gap) => gap.normalizedQuestion === input.normalizedQuestion).length + 1;
    const gap: EvidenceGap = {
      id: createId("gap"),
      ...input,
      similarQuestionCount,
      createdAt: now,
      updatedAt: now
    };
    const updated = current
      .map((existing) =>
        existing.normalizedQuestion === input.normalizedQuestion
          ? { ...existing, similarQuestionCount, updatedAt: now }
          : existing
      )
      .concat(gap);
    this.gapsByWorkspace.set(input.workspaceId, updated);
    return gap;
  }

  async listForWorkspace(workspaceId: BrandedId<"ws">): Promise<EvidenceGap[]> {
    return this.gapsByWorkspace.get(workspaceId) ?? [];
  }
}
