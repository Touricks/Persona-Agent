// Worker run repository and idempotent attempt wrapper for PersonaMemory workers.
import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { classifyWorkerError, redactWorkerError } from "./errors";

export type WorkerRunStatus = "started" | "succeeded" | "retryable_failed" | "final_failed" | "cancelled";

export interface WorkerRunInput {
  workspaceId?: string;
  queueName: string;
  jobId: string;
  workerName: string;
  attemptNumber: number;
}

export interface WorkerRunRow {
  id: string;
  workspaceId?: string;
  queueName: string;
  jobId: string;
  workerName: string;
  status: WorkerRunStatus;
  attemptNumber: number;
}

export interface WorkerRunStartResult {
  runId?: string;
  shouldExecute: boolean;
}

export type WorkerRunExecutionResult = { status: "executed"; runId: string } | { status: "duplicate_skipped"; runId?: string };

export class WorkerRunRepository {
  private readonly pool: Pool;

  // Creates a worker run repository over a Postgres pool.
  constructor(pool: Pool) {
    this.pool = pool;
  }

  // Records a worker run start unless this job attempt was already seen.
  async startRun(input: WorkerRunInput): Promise<WorkerRunStartResult> {
    const runId = `worker_run_${randomUUID()}`;
    const result = await this.pool.query<{ id: string }>(
      `INSERT INTO worker_runs (id, workspace_id, queue_name, job_id, worker_name, status, attempt_number)
       VALUES ($1, $2, $3, $4, $5, 'started', $6)
       ON CONFLICT (job_id, attempt_number) DO NOTHING
       RETURNING id`,
      [runId, input.workspaceId, input.queueName, input.jobId, input.workerName, input.attemptNumber]
    );
    const row = result.rows[0];

    if (row === undefined) {
      const existing = await this.findByJobAttempt(input.jobId, input.attemptNumber);
      return existing === undefined ? { shouldExecute: false } : { runId: existing.id, shouldExecute: false };
    }

    return { runId: row.id, shouldExecute: true };
  }

  // Marks a worker run finished with status and optional redacted error.
  async finishRun(runId: string, status: Exclude<WorkerRunStatus, "started">, redactedError?: string): Promise<void> {
    await this.pool.query(
      `UPDATE worker_runs
          SET status = $2,
              finished_at = now(),
              redacted_error = $3
        WHERE id = $1`,
      [runId, status, redactedError]
    );
  }

  // Lists worker run rows for a job id.
  async listByJobId(jobId: string): Promise<WorkerRunRow[]> {
    const result = await this.pool.query<WorkerRunRowRecord>(
      "SELECT * FROM worker_runs WHERE job_id = $1 ORDER BY attempt_number ASC",
      [jobId]
    );
    return result.rows.map(mapWorkerRunRow);
  }

  // Finds a worker run row by job id and attempt number.
  private async findByJobAttempt(jobId: string, attemptNumber: number): Promise<WorkerRunRow | undefined> {
    const result = await this.pool.query<WorkerRunRowRecord>(
      "SELECT * FROM worker_runs WHERE job_id = $1 AND attempt_number = $2",
      [jobId, attemptNumber]
    );
    const row = result.rows[0];
    return row === undefined ? undefined : mapWorkerRunRow(row);
  }
}

// Runs a handler once per job attempt while recording worker_runs lifecycle state.
export async function runWithWorkerRunLog(
  repository: WorkerRunRepository,
  input: WorkerRunInput,
  handler: () => Promise<void>
): Promise<WorkerRunExecutionResult> {
  const start = await repository.startRun(input);
  if (!start.shouldExecute) {
    return start.runId === undefined
      ? { status: "duplicate_skipped" }
      : { status: "duplicate_skipped", runId: start.runId };
  }

  if (start.runId === undefined) {
    throw new Error("Worker run start returned no run id");
  }

  try {
    await handler();
    await repository.finishRun(start.runId, "succeeded");
    return { status: "executed", runId: start.runId };
  } catch (error) {
    const classification = classifyWorkerError(error);
    const status = workerStatusForClassification(classification);
    await repository.finishRun(start.runId, status, redactWorkerError(error));
    throw error;
  }
}

interface WorkerRunRowRecord {
  id: string;
  workspace_id: string | null;
  queue_name: string;
  job_id: string;
  worker_name: string;
  status: WorkerRunStatus;
  attempt_number: number;
}

// Maps failure classification into worker_runs status values.
function workerStatusForClassification(classification: ReturnType<typeof classifyWorkerError>): Exclude<WorkerRunStatus, "started"> {
  switch (classification) {
    case "retryable_dependency":
    case "retryable_provider":
      return "retryable_failed";
    case "final_validation":
    case "final_invariant":
      return "final_failed";
    case "cancelled":
      return "cancelled";
  }
}

// Maps snake_case Postgres rows into worker run row objects.
function mapWorkerRunRow(row: WorkerRunRowRecord): WorkerRunRow {
  const mapped: WorkerRunRow = {
    id: row.id,
    queueName: row.queue_name,
    jobId: row.job_id,
    workerName: row.worker_name,
    status: row.status,
    attemptNumber: row.attempt_number
  };
  if (row.workspace_id !== null) {
    mapped.workspaceId = row.workspace_id;
  }
  return mapped;
}
