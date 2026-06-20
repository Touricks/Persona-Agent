import type { Context, Next } from "hono";

import { createId } from "@persona-agent/contracts";

import { apiLogger, type ApiRequestLogFields } from "../observability/logger.js";

export async function requestLogging(c: Context, next: Next) {
  const started = Date.now();
  const requestId = c.req.header("x-request-id") ?? createId("req");
  c.header("x-request-id", requestId);
  await next();
  const fields: ApiRequestLogFields = {
    request_id: requestId,
    method: c.req.method,
    path: new URL(c.req.url).pathname,
    status: c.res.status,
    duration_ms: Date.now() - started
  };
  apiLogger.info(fields, "api_request");
}
