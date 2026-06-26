import type {
  BrandedId,
  CreatePersonalityExtractionRunInput,
  PersonalityExtractionRun,
  PersonalitySignal,
  PersonalitySignalInput
} from "@persona-agent/contracts";
import { createId } from "@persona-agent/contracts";

export interface PersonalityRepository {
  createRun(input: CreatePersonalityExtractionRunInput): Promise<PersonalityExtractionRun>;
  completeRun(runId: BrandedId<"prun">, signals: PersonalitySignalInput[], providerTraceRef?: string | null): Promise<{
    run: PersonalityExtractionRun;
    signals: PersonalitySignal[];
  }>;
  failRun(runId: BrandedId<"prun">, reason: string, providerTraceRef?: string | null): Promise<PersonalityExtractionRun>;
  getLatestForWorkspace(workspaceId: BrandedId<"ws">): Promise<{
    run: PersonalityExtractionRun | null;
    signals: PersonalitySignal[];
  }>;
}

export class InMemoryPersonalityRepository implements PersonalityRepository {
  private readonly runs = new Map<BrandedId<"prun">, PersonalityExtractionRun>();
  private readonly runOrderByWorkspace = new Map<BrandedId<"ws">, BrandedId<"prun">[]>();
  private readonly signalsByRun = new Map<BrandedId<"prun">, PersonalitySignal[]>();

  async createRun(input: CreatePersonalityExtractionRunInput): Promise<PersonalityExtractionRun> {
    const now = new Date().toISOString();
    const run: PersonalityExtractionRun = {
      id: createId("prun"),
      workspaceId: input.workspaceId,
      dimensionSet: input.dimensionSet,
      orientationSnapshot: input.orientationSnapshot,
      signalIds: [],
      providerTraceRef: input.providerTraceRef,
      status: "pending",
      failureReason: null,
      createdAt: now,
      updatedAt: now
    };
    this.runs.set(run.id, run);
    this.runOrderByWorkspace.set(input.workspaceId, [...(this.runOrderByWorkspace.get(input.workspaceId) ?? []), run.id]);
    return run;
  }

  async completeRun(runId: BrandedId<"prun">, signals: PersonalitySignalInput[], providerTraceRef?: string | null) {
    const run = this.requireRun(runId);
    const now = new Date().toISOString();
    const savedSignals = signals.map((signal) => ({
      ...signal,
      id: createId("psig"),
      runId,
      createdAt: now
    }));
    const completed: PersonalityExtractionRun = {
      ...run,
      signalIds: savedSignals.map((signal) => signal.id),
      providerTraceRef: providerTraceRef ?? run.providerTraceRef,
      status: "completed",
      failureReason: null,
      updatedAt: now
    };
    this.runs.set(runId, completed);
    this.signalsByRun.set(runId, savedSignals);
    return { run: completed, signals: savedSignals };
  }

  async failRun(runId: BrandedId<"prun">, reason: string, providerTraceRef?: string | null): Promise<PersonalityExtractionRun> {
    const run = this.requireRun(runId);
    const failed: PersonalityExtractionRun = {
      ...run,
      providerTraceRef: providerTraceRef ?? run.providerTraceRef,
      status: "failed",
      failureReason: reason,
      updatedAt: new Date().toISOString()
    };
    this.runs.set(runId, failed);
    return failed;
  }

  async getLatestForWorkspace(workspaceId: BrandedId<"ws">) {
    const runId = this.runOrderByWorkspace.get(workspaceId)?.at(-1);
    if (!runId) {
      return { run: null, signals: [] };
    }
    return {
      run: this.runs.get(runId) ?? null,
      signals: this.signalsByRun.get(runId) ?? []
    };
  }

  private requireRun(runId: BrandedId<"prun">): PersonalityExtractionRun {
    const run = this.runs.get(runId);
    if (!run) {
      throw new Error(`Personality extraction run not found: ${runId}`);
    }
    return run;
  }
}
