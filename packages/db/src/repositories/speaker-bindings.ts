import type { BrandedId, ProductRole, SpeakerBindingInput } from "@persona-agent/contracts";
import { createId } from "@persona-agent/contracts";

import { RepositoryError } from "./errors.js";

export interface SpeakerBindingRecord extends SpeakerBindingInput {
  id: BrandedId<"bind">;
  workspaceId: BrandedId<"ws">;
  confirmedByUser: true;
  createdAt: Date;
  updatedAt: Date;
}

export interface SpeakerBindingRepository {
  replaceForWorkspace(workspaceId: BrandedId<"ws">, bindings: SpeakerBindingInput[]): Promise<SpeakerBindingRecord[]>;
  listForWorkspace(workspaceId: BrandedId<"ws">): Promise<SpeakerBindingRecord[]>;
}

export class InMemorySpeakerBindingRepository implements SpeakerBindingRepository {
  private readonly bindings = new Map<BrandedId<"ws">, SpeakerBindingRecord[]>();

  async replaceForWorkspace(
    workspaceId: BrandedId<"ws">,
    bindings: SpeakerBindingInput[]
  ): Promise<SpeakerBindingRecord[]> {
    const now = new Date();
    const next = bindings.map((binding) => ({
      ...binding,
      id: createId("bind"),
      workspaceId,
      confirmedByUser: true as const,
      createdAt: now,
      updatedAt: now
    }));
    this.bindings.set(workspaceId, next);
    return next;
  }

  async listForWorkspace(workspaceId: BrandedId<"ws">): Promise<SpeakerBindingRecord[]> {
    const bindings = this.bindings.get(workspaceId);
    if (!bindings) {
      throw new RepositoryError("not_found", `No speaker bindings found for workspace: ${workspaceId}`);
    }
    return bindings;
  }
}

export function validateRequiredRoles(bindings: readonly SpeakerBindingInput[]): { ok: true } | { ok: false; missing: ProductRole[] } {
  const roles = new Set(bindings.map((binding) => binding.role));
  const missing = (["ideal_role", "user"] as const).filter((role) => !roles.has(role));
  return missing.length === 0 ? { ok: true } : { ok: false, missing };
}
