import pino from "pino";

export type WorkerJobLogContext = {
  job_name: string;
  correlation_id?: string;
};

export const workerLogger = pino({
  name: "persona-agent-worker",
  level: process.env.LOG_LEVEL ?? (process.env.NODE_ENV === "test" ? "silent" : "info")
});

export function createWorkerJobLogger(context: WorkerJobLogContext) {
  return workerLogger.child(context);
}
