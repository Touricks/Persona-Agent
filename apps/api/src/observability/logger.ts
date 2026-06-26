import pino from "pino";

export type ApiRequestLogFields = {
  request_id: string;
  method: string;
  path: string;
  status: number;
  duration_ms: number;
};

export const apiLogger = pino({
  name: "persona-agent-api",
  level: process.env.LOG_LEVEL ?? (process.env.NODE_ENV === "test" ? "silent" : "info")
});
