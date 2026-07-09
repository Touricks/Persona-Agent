// Browser-side Transfer API client: export download, two-phase person import, workspace import,
// client-side package preview, and the frontend file naming rules (ADR-020 Q10).
import {
  personaTransferPackageSchema,
  transferImportPlanResponseSchema,
  transferImportPlanSchema,
  transferPersonImportResponseSchema,
  workspaceTransferImportResponseSchema,
  type PersonaTransferPackage,
  type TransferCounterpartDecision,
  type TransferImportPlan,
  type TransferPersonDecision,
  type TransferPersonImportResponse,
  type WorkspaceTransferImportResponse
} from "@persona-memory/contracts";
import { buildWebApiUrl, resolvePersonaMemoryWebApiBaseUrl } from "../workspaces/workspace-client";

// Same value as the API route-level bodyLimit; the client pre-checks before uploading (ADR-020 Q2).
export const transferImportMaxFileBytes = 20 * 1024 * 1024;

export interface TransferApiErrorState {
  status: "error";
  errorCode: string;
  message: string;
  statusCode?: number;
  issues?: Array<{ path: string; message: string }>;
}

export type ExportTransferPackageResult = { status: "ready"; pkg: PersonaTransferPackage } | TransferApiErrorState;

export type PlanTransferImportResult = { status: "ready"; plan: TransferImportPlan } | TransferApiErrorState;

export type ExecuteTransferImportResult =
  | { status: "ready"; response: TransferPersonImportResponse }
  // 409 decision-set mismatch: the freshest plan rides along for in-place step-2 rerender.
  | { status: "replan"; message: string; plan: TransferImportPlan }
  | TransferApiErrorState;

export type ImportWorkspaceFromFileResult = { status: "ready"; response: WorkspaceTransferImportResponse } | TransferApiErrorState;

export interface TransferApiClientOptions {
  apiBaseUrl?: string;
  fetcher?: typeof fetch;
}

// Fetches an export package (workspace kind without roleId, person kind with) as pure JSON.
export async function exportTransferPackage(
  workspaceId: string,
  roleId?: string,
  options: TransferApiClientOptions = {}
): Promise<ExportTransferPackageResult> {
  const query = roleId === undefined ? "" : `?roleId=${encodeURIComponent(roleId)}`;
  const result = await requestTransferJson(
    "GET",
    `/api/workspaces/${encodeURIComponent(workspaceId)}/transfer/export${query}`,
    undefined,
    options
  );
  if (!result.ok) {
    return result.error;
  }

  try {
    return { status: "ready", pkg: personaTransferPackageSchema.parse(result.body) };
  } catch (error) {
    return responseParseError(error);
  }
}

// Runs the read-only person import analysis (step 1 → step 2 transition).
export async function planTransferImport(
  workspaceId: string,
  fileContent: string,
  options: TransferApiClientOptions = {}
): Promise<PlanTransferImportResult> {
  const result = await requestTransferJson(
    "POST",
    `/api/workspaces/${encodeURIComponent(workspaceId)}/transfer/import-plan`,
    { fileContent },
    options
  );
  if (!result.ok) {
    return result.error;
  }

  try {
    return { status: "ready", plan: transferImportPlanResponseSchema.parse(result.body).plan };
  } catch (error) {
    return responseParseError(error);
  }
}

// Executes the person import with explicit landing decisions; 409 returns the fresh plan in place.
export async function executeTransferImport(
  workspaceId: string,
  request: { fileContent: string; personDecision: TransferPersonDecision; counterpartDecisions: TransferCounterpartDecision[] },
  options: TransferApiClientOptions = {}
): Promise<ExecuteTransferImportResult> {
  const result = await requestTransferJson(
    "POST",
    `/api/workspaces/${encodeURIComponent(workspaceId)}/transfer/import`,
    request,
    options
  );
  if (!result.ok) {
    const replanPlan = extractReplanPlan(result.rawBody);
    if (result.error.statusCode === 409 && replanPlan !== undefined) {
      return { status: "replan", message: result.error.message, plan: replanPlan };
    }
    return result.error;
  }

  try {
    return { status: "ready", response: transferPersonImportResponseSchema.parse(result.body) };
  } catch (error) {
    return responseParseError(error);
  }
}

// Imports a workspace transfer file as a new workspace (Workbench dialog step 2).
export async function importWorkspaceFromFile(
  request: { fileContent: string; workspaceName: string },
  options: TransferApiClientOptions = {}
): Promise<ImportWorkspaceFromFileResult> {
  const result = await requestTransferJson("POST", "/api/workspaces/import", request, options);
  if (!result.ok) {
    return result.error;
  }

  try {
    return { status: "ready", response: workspaceTransferImportResponseSchema.parse(result.body) };
  } catch (error) {
    return responseParseError(error);
  }
}

export interface TransferPackagePreview {
  kind: PersonaTransferPackage["kind"];
  personaSchemaVersion: string;
  workspaceName?: string;
  roleCount: number;
  snapshotCount: number;
  personDisplayName?: string;
}

// Reason codes for client-side pre-validation failures; the UI maps them to translated copy so this
// logic module stays free of user-facing strings (i18n separation boundary).
export type TransferPreviewInvalidReason = "invalid_json" | "invalid_package";

export type TransferPackagePreviewResult =
  | { status: "ready"; preview: TransferPackagePreview }
  | { status: "invalid"; reason: TransferPreviewInvalidReason };

// Client-side zod pre-validation for upload steps: builds the package summary (role count, snapshot
// count, schema version) without any network call. The server re-verifies everything.
export function previewTransferPackage(fileContent: string): TransferPackagePreviewResult {
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(fileContent);
  } catch {
    return { status: "invalid", reason: "invalid_json" };
  }
  const parsed = personaTransferPackageSchema.safeParse(parsedJson);
  if (!parsed.success) {
    return { status: "invalid", reason: "invalid_package" };
  }
  const pkg = parsed.data;
  const mainDocumentRoleId = pkg.kind === "person" ? pkg.documents[0]?.roleId : undefined;
  const personDisplayName =
    mainDocumentRoleId === undefined ? undefined : pkg.roles.find((role) => role.id === mainDocumentRoleId)?.displayName;

  return {
    status: "ready",
    preview: {
      kind: pkg.kind,
      personaSchemaVersion: pkg.personaSchemaVersion,
      ...(pkg.workspaceName === undefined ? {} : { workspaceName: pkg.workspaceName }),
      roleCount: pkg.roles.length,
      snapshotCount: pkg.documents.length,
      ...(personDisplayName === undefined ? {} : { personDisplayName })
    }
  };
}

// Frontend equivalent of the backend sanitizeFilename cleanup: keep [A-Za-z0-9._-], collapse the
// rest to underscores, and fall back to a kind-based slug when nothing survives (CJK names).
export function sanitizeTransferSlug(name: string, kind: PersonaTransferPackage["kind"]): string {
  const cleaned = name.replace(/[^A-Za-z0-9._-]+/gu, "_").replace(/^_+|_+$/gu, "");

  return cleaned.length > 0 ? cleaned : kind === "workspace" ? "workspace" : "person";
}

// Builds the download filename `{slug}-{YYYYMMDD}.persona-transfer.json` from the local date.
export function buildTransferFileName(subjectName: string, kind: PersonaTransferPackage["kind"], now: Date = new Date()): string {
  const year = now.getFullYear().toString().padStart(4, "0");
  const month = (now.getMonth() + 1).toString().padStart(2, "0");
  const day = now.getDate().toString().padStart(2, "0");

  return `${sanitizeTransferSlug(subjectName, kind)}-${year}${month}${day}.persona-transfer.json`;
}

// Triggers a programmatic blob download (never an <a href> to the proxy: typed error bodies would
// open as a page instead of surfacing in the dialog — frontend decision #6).
export function downloadTransferPackage(pkg: PersonaTransferPackage, fileName: string): void {
  const blob = new Blob([JSON.stringify(pkg, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

interface TransferJsonSuccess {
  ok: true;
  body: unknown;
}

interface TransferJsonFailure {
  ok: false;
  error: TransferApiErrorState;
  rawBody: unknown;
}

type TransferJsonResult = TransferJsonSuccess | TransferJsonFailure;

// Sends one JSON request to the same-origin Next proxy surface.
async function requestTransferJson(
  method: "GET" | "POST",
  path: string,
  payload: unknown,
  options: TransferApiClientOptions
): Promise<TransferJsonResult> {
  const fetcher = options.fetcher ?? fetch;
  const apiBaseUrl = options.apiBaseUrl ?? resolvePersonaMemoryWebApiBaseUrl();
  const init: RequestInit = {
    method,
    headers: {
      "content-type": "application/json"
    }
  };
  if (payload !== undefined) {
    init.body = JSON.stringify(payload);
  }

  try {
    const response = await fetcher(buildWebApiUrl(path, apiBaseUrl), init);
    const body = await readResponseJson(response);
    if (!response.ok) {
      return { ok: false, error: apiErrorFromResponse(response.status, body), rawBody: body };
    }

    return { ok: true, body };
  } catch (error) {
    return {
      ok: false,
      error: {
        status: "error",
        errorCode: "API_UNAVAILABLE",
        message: error instanceof Error ? error.message : "Transfer API is unavailable."
      },
      rawBody: undefined
    };
  }
}

// Reads response JSON while tolerating empty or malformed error bodies.
async function readResponseJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return {};
  }
}

// Extracts the sibling plan payload from a 409 replan error body when present.
function extractReplanPlan(body: unknown): TransferImportPlan | undefined {
  if (typeof body !== "object" || body === null) {
    return undefined;
  }
  const candidate = (body as { plan?: unknown }).plan;
  const parsed = transferImportPlanSchema.safeParse(candidate);

  return parsed.success ? parsed.data : undefined;
}

// Converts a Product API error envelope into a displayable transfer error.
function apiErrorFromResponse(statusCode: number, body: unknown): TransferApiErrorState {
  const envelope = body as { error?: { code?: unknown; message?: unknown; issues?: unknown } };
  const code = typeof envelope.error?.code === "string" ? envelope.error.code : "TRANSFER_API_ERROR";
  const message = typeof envelope.error?.message === "string" ? envelope.error.message : `Transfer API returned ${statusCode}.`;
  const issues = Array.isArray(envelope.error?.issues) ? normalizeIssues(envelope.error.issues) : undefined;

  return {
    status: "error",
    errorCode: code,
    message,
    statusCode,
    ...(issues === undefined ? {} : { issues })
  };
}

// Normalizes validation issues from API envelopes for compact rendering.
function normalizeIssues(issues: unknown[]): Array<{ path: string; message: string }> {
  return issues.flatMap((issue) => {
    if (typeof issue !== "object" || issue === null) {
      return [];
    }
    const candidate = issue as { path?: unknown; message?: unknown };
    if (typeof candidate.path !== "string" || typeof candidate.message !== "string") {
      return [];
    }

    return [{ path: candidate.path, message: candidate.message }];
  });
}

// Builds the UI error shown when a successful response fails contract validation.
function responseParseError(error: unknown): TransferApiErrorState {
  return {
    status: "error",
    errorCode: "CLIENT_RESPONSE_PARSE_ERROR",
    message: error instanceof Error ? error.message : "Transfer API returned an unexpected response."
  };
}
