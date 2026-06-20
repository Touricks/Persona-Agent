import pino from "pino";

export type ApiRequestLogFields = {
  request_id: string;
  method: string;
  path: string;
  status: number;
  duration_ms: number;
};

// Keep request_id on every API log line so Newman, browser tests, and worker traces can be correlated.
export const apiLogger = pino({
  name: "persona-agent-api",
  level: process.env.LOG_LEVEL ?? (process.env.NODE_ENV === "test" ? "silent" : "info")
});
