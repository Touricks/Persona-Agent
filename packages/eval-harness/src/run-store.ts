// Per-run persistence under eval/runs/<runId>/ enabling stage-granular resume and post-hoc analysis.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import {
  evalRunRecordSchema,
  type EvalRunRecord,
  type EvalRunStage,
  type EvalRunStageRecord
} from "@persona-memory/contracts/eval";

export const runRecordFileName = "run-record.json";

export interface RunStoreOptions {
  runsRoot: string;
  runId: string;
}

// Owns one run directory: the durable run record plus named JSON artifacts (responses, documents).
export class RunStore {
  private readonly runDir: string;

  constructor(options: RunStoreOptions) {
    this.runDir = join(options.runsRoot, options.runId);
    mkdirSync(this.runDir, { recursive: true });
  }

  // Absolute path of this run directory for reporting.
  get directory(): string {
    return this.runDir;
  }

  // Loads the persisted run record when this run was started before; undefined for fresh runs.
  loadRecord(): EvalRunRecord | undefined {
    const recordPath = join(this.runDir, runRecordFileName);
    if (!existsSync(recordPath)) {
      return undefined;
    }

    return evalRunRecordSchema.parse(JSON.parse(readFileSync(recordPath, "utf8")));
  }

  // Persists the run record; every stage transition writes through here.
  saveRecord(record: EvalRunRecord): void {
    const parsed = evalRunRecordSchema.parse(record);
    writeFileSync(join(this.runDir, runRecordFileName), `${JSON.stringify(parsed, null, 2)}\n`, "utf8");
  }

  // Returns true when the record already contains the given completed stage.
  hasStage(record: EvalRunRecord | undefined, stage: EvalRunStage): boolean {
    return record !== undefined && record.stages.some((entry) => entry.stage === stage);
  }

  // Appends one completed stage with timestamp and persists the record.
  appendStage(record: EvalRunRecord, stage: EvalRunStage, at: string, detail?: Record<string, unknown>): EvalRunRecord {
    const stageRecord: EvalRunStageRecord = { stage, at, ...(detail === undefined ? {} : { detail }) };
    const next: EvalRunRecord = { ...record, stages: [...record.stages, stageRecord] };
    this.saveRecord(next);
    return next;
  }

  // Saves one named JSON artifact (stage response snapshot, PersonaDocument, trace excerpt).
  saveArtifact(name: string, value: unknown): void {
    writeFileSync(join(this.runDir, `${name}.json`), `${JSON.stringify(value, null, 2)}\n`, "utf8");
  }

  // Loads one named JSON artifact or undefined when absent.
  loadArtifact(name: string): unknown {
    const artifactPath = join(this.runDir, `${name}.json`);
    if (!existsSync(artifactPath)) {
      return undefined;
    }

    return JSON.parse(readFileSync(artifactPath, "utf8"));
  }
}
