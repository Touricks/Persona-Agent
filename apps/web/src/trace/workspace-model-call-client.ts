// Contract-validated client for the canonical workspace model-call Trace read surface.
import {
  workspaceModelCallAvailabilitySchema,
  workspaceModelCallDetailResponseSchema,
  workspaceModelCallListResponseSchema,
  type WorkspaceModelCallAvailability,
  type WorkspaceModelCallDetailResponse,
  type WorkspaceModelCallListResponse
} from "@persona-memory/contracts";
import { buildWebApiUrl, resolvePersonaMemoryWebApiBaseUrl } from "../workspaces/workspace-client";

export interface WorkspaceModelCallFilters {
  from?: string;
  modelRef?: string;
  providerSurfaceId?: string;
  status?: "failed" | "succeeded";
  to?: string;
}

export interface WorkspaceModelCallClientOptions {
  apiBaseUrl?: string;
  fetcher?: typeof fetch;
  requestHeaders?: Record<string, string>;
}

export interface TraceUnavailableState {
  status: "unavailable";
  code: string;
  statusCode?: number;
  traceAvailability?: WorkspaceModelCallAvailability;
}

export type WorkspaceModelCallListState =
  | { status: "loading" }
  | { status: "ready"; data: WorkspaceModelCallListResponse }
  | TraceUnavailableState;

export type WorkspaceModelCallDetailState =
  | { status: "loading" }
  | { status: "ready"; data: WorkspaceModelCallDetailResponse }
  | TraceUnavailableState;

export async function listWorkspaceModelCalls(
  workspaceId: string,
  input: WorkspaceModelCallFilters & { cursor?: string; limit?: number } = {},
  options: WorkspaceModelCallClientOptions = {}
): Promise<WorkspaceModelCallListState> {
  const result = await requestTraceJson(buildWorkspaceModelCallListPath(workspaceId, input), options);
  if (result.status === "unavailable") {
    return result;
  }
  const parsed = workspaceModelCallListResponseSchema.safeParse(result.body);
  return parsed.success ? { status: "ready", data: parsed.data } : { status: "unavailable", code: "response_invalid" };
}

export async function getWorkspaceModelCall(
  workspaceId: string,
  modelCallId: string,
  options: WorkspaceModelCallClientOptions = {}
): Promise<WorkspaceModelCallDetailState> {
  const result = await requestTraceJson(buildWorkspaceModelCallDetailPath(workspaceId, modelCallId), options);
  if (result.status === "unavailable") {
    return result;
  }
  const parsed = workspaceModelCallDetailResponseSchema.safeParse(result.body);
  return parsed.success ? { status: "ready", data: parsed.data } : { status: "unavailable", code: "response_invalid" };
}

export function buildWorkspaceModelCallListPath(
  workspaceId: string,
  input: WorkspaceModelCallFilters & { cursor?: string; limit?: number } = {}
): string {
  const query = new URLSearchParams();
  if (input.limit !== undefined) query.set("limit", String(input.limit));
  if (input.cursor !== undefined) query.set("cursor", input.cursor);
  if (input.status !== undefined) query.set("status", input.status);
  if (input.modelRef !== undefined && input.modelRef.length > 0) query.set("modelRef", input.modelRef);
  if (input.providerSurfaceId !== undefined && input.providerSurfaceId.length > 0) query.set("providerSurfaceId", input.providerSurfaceId);
  if (input.from !== undefined && input.from.length > 0) query.set("from", input.from);
  if (input.to !== undefined && input.to.length > 0) query.set("to", input.to);
  const suffix = query.toString();
  const path = `/api/workspaces/${encodeURIComponent(workspaceId)}/trace/model-calls`;
  return suffix.length === 0 ? path : `${path}?${suffix}`;
}

export function buildWorkspaceModelCallDetailPath(workspaceId: string, modelCallId: string): string {
  return `/api/workspaces/${encodeURIComponent(workspaceId)}/trace/model-calls/${encodeURIComponent(modelCallId)}`;
}

type TraceJsonState = { status: "ready"; body: unknown } | TraceUnavailableState;

async function requestTraceJson(path: string, options: WorkspaceModelCallClientOptions): Promise<TraceJsonState> {
  const fetcher = options.fetcher ?? fetch;
  try {
    const response = await fetcher(buildWebApiUrl(path, options.apiBaseUrl ?? resolvePersonaMemoryWebApiBaseUrl()), {
      cache: "no-store",
      ...(options.requestHeaders === undefined || Object.keys(options.requestHeaders).length === 0
        ? {}
        : { headers: options.requestHeaders })
    });
    const body = await readJson(response);
    if (!response.ok) {
      const envelope = asRecord(body);
      const error = asRecord(envelope?.error);
      const details = asRecord(error?.details);
      const parsedAvailability = workspaceModelCallAvailabilitySchema.safeParse(details?.traceAvailability);
      return {
        status: "unavailable",
        code: typeof error?.code === "string" ? error.code : "api_error",
        statusCode: response.status,
        ...(parsedAvailability.success ? { traceAvailability: parsedAvailability.data } : {})
      };
    }
    return { status: "ready", body };
  } catch {
    return { status: "unavailable", code: "network_error" };
  }
}

async function readJson(response: Response): Promise<unknown> {
  const text = await response.text();
  if (text.length === 0) return {};
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return {};
  }
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
}
