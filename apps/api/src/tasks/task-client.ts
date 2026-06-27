import type {
  ImportNormalizationJobPayload,
  JobPayload,
  JobQueueName,
  OutboxPublishJobPayload
} from "@persona-agent/contracts";

export interface TaskEnqueueResult {
  queueName: JobQueueName;
  jobId: string;
  enqueued: boolean;
  dependencyStatus: "ready" | "dependency_unavailable";
  recoverability: "none" | "retry";
}

export interface ApiTaskClient {
  enqueueImportNormalization(payload: ImportNormalizationJobPayload): Promise<TaskEnqueueResult>;
  enqueueOutboxPublish(payload: OutboxPublishJobPayload): Promise<TaskEnqueueResult>;
  enqueue<QueueName extends JobQueueName>(queueName: QueueName, payload: JobPayload<QueueName>): Promise<TaskEnqueueResult>;
  close(): Promise<void>;
}
