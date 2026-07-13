// Runtime readiness for ADR-022 workspace model-call observability. This module never reads or writes
// business Trace objects; its object-store canary uses only unique temporary keys under system/.
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { isArtifactNotFoundError, type ArtifactStore } from "@persona-memory/object-store";
import type { WorkerHeartbeatRepository } from "@persona-memory/db";
import type { SystemReadinessCheck } from "./routes/system";

export const traceCanaryIntervalMs = 30_000;
export const traceCanaryFreshnessMs = 90_000;
export const traceWriterHeartbeatFreshnessMs = 45_000;
export const traceCanaryDeleteAbsenceAttempts = 3;
export const traceCanaryDeleteAbsenceDelayMs = 250;
export const traceCaptureHeartbeatName = "workspace-model-call-capture";
export const traceProjectorHeartbeatName = "workspace-model-call-projector";

export type TraceCanaryFailureCode = "put_failed" | "get_failed" | "hash_mismatch" | "cleanup_failed";

export interface TraceCanaryState {
  lastSucceededAt?: Date;
  lastFailure?: {
    code: TraceCanaryFailureCode;
    occurredAt: Date;
  };
}

export interface TraceObjectStoreCanaryOptions {
  now?: () => Date;
  randomBytes?: (size: number) => Buffer;
  randomUuid?: () => string;
  sleep?: (ms: number) => Promise<void>;
}

// Performs the required unique-key put/get/hash/delete/post-delete-absence sequence. Failures retain
// only stable codes and timestamps so readiness never emits storage credentials or provider payloads.
export class TraceObjectStoreCanary {
  private interval: NodeJS.Timeout | undefined;
  private state: TraceCanaryState = {};
  private running = false;
  private readonly now: () => Date;
  private readonly bytes: (size: number) => Buffer;
  private readonly uuid: () => string;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(
    private readonly artifactStore: ArtifactStore,
    options: TraceObjectStoreCanaryOptions = {}
  ) {
    this.now = options.now ?? (() => new Date());
    this.bytes = options.randomBytes ?? randomBytes;
    this.uuid = options.randomUuid ?? randomUUID;
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  }

  // Starts an immediate detached probe plus the required 30-second cadence. The caller must stop it at
  // API shutdown; no request handler performs a write itself.
  start(): void {
    if (this.interval !== undefined) {
      return;
    }
    void this.runOnce();
    this.interval = setInterval(() => {
      void this.runOnce();
    }, traceCanaryIntervalMs);
    this.interval.unref();
  }

  stop(): void {
    if (this.interval !== undefined) {
      clearInterval(this.interval);
      this.interval = undefined;
    }
  }

  getState(): TraceCanaryState {
    return {
      ...(this.state.lastSucceededAt === undefined ? {} : { lastSucceededAt: this.state.lastSucceededAt }),
      ...(this.state.lastFailure === undefined ? {} : { lastFailure: { ...this.state.lastFailure } })
    };
  }

  async runOnce(): Promise<void> {
    if (this.running) {
      return;
    }
    this.running = true;
    const key = `system/trace-canary/${this.uuid()}`;
    const expected = this.bytes(32);
    const expectedSha256 = sha256(expected);
    let written = false;
    let deleteAttempted = false;

    try {
      try {
        await this.artifactStore.put({ key, body: expected, contentType: "application/octet-stream" });
        written = true;
      } catch {
        throw new TraceCanaryFailure("put_failed");
      }

      let object;
      try {
        object = await this.artifactStore.get(key);
      } catch {
        throw new TraceCanaryFailure("get_failed");
      }
      const received = Buffer.from(object.body);
      if (!received.equals(expected) || sha256(received) !== expectedSha256 || object.reference.sha256 !== expectedSha256) {
        throw new TraceCanaryFailure("hash_mismatch");
      }

      deleteAttempted = true;
      try {
        await this.artifactStore.delete(key);
      } catch {
        throw new TraceCanaryFailure("cleanup_failed");
      }
      await this.assertAbsent(key);
      this.state = { lastSucceededAt: this.now() };
    } catch (error) {
      let code = error instanceof TraceCanaryFailure ? error.code : "get_failed";
      // A failed put leaves no object under our control. For any pre-delete failure after a put, attempt
      // cleanup once; an inability to remove/confirm removal is more important than the original failure.
      if (written && !deleteAttempted) {
        try {
          await this.artifactStore.delete(key);
          await this.assertAbsent(key);
        } catch {
          code = "cleanup_failed";
        }
      }
      this.state = { ...this.state, lastFailure: { code, occurredAt: this.now() } };
    } finally {
      this.running = false;
    }
  }

  private async assertAbsent(key: string): Promise<void> {
    for (let attempt = 0; attempt < traceCanaryDeleteAbsenceAttempts; attempt += 1) {
      try {
        await this.artifactStore.stat(key);
      } catch (error) {
        if (isArtifactNotFoundError(error)) {
          return;
        }
        throw new TraceCanaryFailure("cleanup_failed");
      }
      if (attempt < traceCanaryDeleteAbsenceAttempts - 1) {
        await this.sleep(traceCanaryDeleteAbsenceDelayMs);
      }
    }
    throw new TraceCanaryFailure("cleanup_failed");
  }
}

export interface TraceReadinessServiceDependencies {
  canary: Pick<TraceObjectStoreCanary, "getState">;
  database: {
    query(query: string): Promise<unknown>;
  };
  workerHeartbeatRepository: Pick<WorkerHeartbeatRepository, "isWorkerQueueHealthy">;
  traceCaptureEnabled?: boolean;
  now?: () => Date;
}

// Computes typed readiness without exposing errors or secrets. Redis is represented by the worker
// heartbeat because a heartbeat is written only after the worker's Redis ping succeeds; capture/projector
// capability labels additionally prove that the two ADR-022 writers are alive.
export class TraceReadinessService {
  private readonly now: () => Date;
  private readonly traceCaptureEnabled: boolean;

  constructor(private readonly dependencies: TraceReadinessServiceDependencies) {
    this.now = dependencies.now ?? (() => new Date());
    this.traceCaptureEnabled = dependencies.traceCaptureEnabled ?? true;
  }

  async getChecks(): Promise<readonly SystemReadinessCheck[]> {
    const postgresReady = await this.isPostgresReady();
    const checks: SystemReadinessCheck[] = [
      {
        name: "postgres",
        source: "runtime-dependency",
        status: postgresReady ? "ready" : "not_ready",
        ...(postgresReady ? {} : { code: "postgres_unavailable" })
      }
    ];
    if (!this.traceCaptureEnabled) {
      return checks;
    }

    const [captureHealthy, projectorHealthy] = await Promise.all([
      this.isWorkerHealthy(traceCaptureHeartbeatName),
      this.isWorkerHealthy(traceProjectorHeartbeatName)
    ]);
    const redisHealthy = captureHealthy || projectorHealthy;
    checks.push(
      {
        name: "redis",
        source: "runtime-dependency",
        status: redisHealthy ? "ready" : "not_ready",
        ...(redisHealthy ? {} : { code: "redis_worker_heartbeat_stale" })
      },
      {
        name: "trace-capture-writer",
        source: "trace-readiness",
        status: captureHealthy ? "ready" : "not_ready",
        ...(captureHealthy ? {} : { code: "capture_writer_heartbeat_stale" })
      },
      {
        name: "trace-projector-writer",
        source: "trace-readiness",
        status: projectorHealthy ? "ready" : "not_ready",
        ...(projectorHealthy ? {} : { code: "projector_writer_heartbeat_stale" })
      },
      this.canaryCheck()
    );
    return checks;
  }

  private async isPostgresReady(): Promise<boolean> {
    try {
      await this.dependencies.database.query("SELECT 1");
      return true;
    } catch {
      return false;
    }
  }

  private async isWorkerHealthy(queueName: string): Promise<boolean> {
    try {
      return await this.dependencies.workerHeartbeatRepository.isWorkerQueueHealthy({
        queueName,
        freshnessMs: traceWriterHeartbeatFreshnessMs
      });
    } catch {
      return false;
    }
  }

  private canaryCheck(): SystemReadinessCheck {
    const state = this.dependencies.canary.getState();
    const lastSucceededAt = state.lastSucceededAt;
    const lastFailure = state.lastFailure;
    // Readiness follows the latest completed probe, not merely the freshness of any historical
    // success. Equal timestamps fail closed so clock granularity cannot let a failure be hidden by
    // an older/equally-timestamped success.
    if (
      lastFailure !== undefined &&
      (lastSucceededAt === undefined || lastFailure.occurredAt.getTime() >= lastSucceededAt.getTime())
    ) {
      return {
        name: "trace-object-store-canary",
        source: "trace-readiness",
        status: "not_ready",
        code: lastFailure.code
      };
    }
    const fresh = lastSucceededAt !== undefined && this.now().getTime() - lastSucceededAt.getTime() < traceCanaryFreshnessMs;
    if (fresh) {
      return { name: "trace-object-store-canary", source: "trace-readiness", status: "ready" };
    }
    return {
      name: "trace-object-store-canary",
      source: "trace-readiness",
      status: "not_ready",
      code: "canary_stale"
    };
  }
}

class TraceCanaryFailure extends Error {
  constructor(readonly code: TraceCanaryFailureCode) {
    super(code);
    this.name = "TraceCanaryFailure";
  }
}

function sha256(value: Uint8Array): string {
  return createHash("sha256").update(value).digest("hex");
}
