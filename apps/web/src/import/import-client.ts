// Client-side source import helpers for the PersonaMemory workbench.
import {
  conversationSourceImportResponseSchema,
  createWorkspaceResponseSchema,
  type ConversationSourceImportRequest,
  type ConversationSourceImportResponse,
  type SourceFormat,
  type WorkspaceRecord
} from "@persona-memory/contracts";

export type ImportWorkspaceMode = "new" | "existing";

export interface ImportFormState {
  workspaceMode: ImportWorkspaceMode;
  workspaceId: string;
  sourceFormat: SourceFormat;
  filename: string;
  rawText: string;
}

export interface ImportSuccessState {
  status: "success";
  workspaceId: string;
  workspace?: WorkspaceRecord;
  importResponse: ConversationSourceImportResponse;
}

export interface ImportErrorState {
  status: "error";
  errorCode: string;
  message: string;
  statusCode?: number;
  issues?: Array<{ path: string; message: string }>;
}

export type ImportSubmissionResult = ImportSuccessState | ImportErrorState;

export interface SubmitConversationImportOptions {
  fetcher?: typeof fetch;
  apiBaseUrl?: string;
  now?: () => Date;
}

interface ApiErrorEnvelope {
  error?: {
    code?: unknown;
    message?: unknown;
    issues?: unknown;
  };
}

interface JsonPostSuccess {
  ok: true;
  body: unknown;
}

interface JsonPostFailure {
  ok: false;
  error: ImportErrorState;
}

type JsonPostResult = JsonPostSuccess | JsonPostFailure;

export const sourceFormatOptions: ReadonlyArray<{
  value: SourceFormat;
  label: string;
  helperText: string;
  accept: string;
}> = [
  {
    value: "feishu_text",
    label: "Feishu text",
    helperText: "Paste or upload Feishu transcript text.",
    accept: ".txt,text/plain"
  },
  {
    value: "canonical_jsonl",
    label: "Canonical JSONL",
    helperText: "Upload newline-delimited canonical message JSON.",
    accept: ".jsonl,application/x-ndjson,application/json"
  }
];

// Submits a source import through the workbench API surface.
export async function submitConversationImport(
  form: ImportFormState,
  options: SubmitConversationImportOptions = {}
): Promise<ImportSubmissionResult> {
  const validationError = validateImportForm(form);
  if (validationError !== undefined) {
    return validationError;
  }

  const fetcher = options.fetcher ?? fetch;
  const apiBaseUrl = options.apiBaseUrl ?? resolvePersonaMemoryApiBaseUrl();
  const now = options.now ?? (() => new Date());
  const filename = normalizedFilename(form.filename, form.sourceFormat);
  const workspaceResult =
    form.workspaceMode === "new"
      ? await createImportWorkspace(fetcher, apiBaseUrl, filename, now)
      : { status: "existing" as const, workspaceId: form.workspaceId.trim() };

  if ("status" in workspaceResult && workspaceResult.status === "error") {
    return workspaceResult;
  }

  const workspaceId = workspaceResult.status === "existing" ? workspaceResult.workspaceId : workspaceResult.workspace.id;
  const importResult = await postJson(fetcher, buildApiUrl(`/api/workspaces/${encodeURIComponent(workspaceId)}/sources`, apiBaseUrl), {
    sourceKind: "uploaded_conversation",
    sourceFormat: form.sourceFormat,
    filename,
    rawText: form.rawText
  } satisfies ConversationSourceImportRequest);

  if (!importResult.ok) {
    return importResult.error;
  }

  try {
    return {
      status: "success",
      workspaceId,
      ...(workspaceResult.status === "created" ? { workspace: workspaceResult.workspace } : {}),
      importResponse: conversationSourceImportResponseSchema.parse(importResult.body)
    };
  } catch (error) {
    return responseParseError(error);
  }
}

// Builds a default form state for the import page.
export function createInitialImportFormState(): ImportFormState {
  return {
    workspaceMode: "new",
    workspaceId: "",
    sourceFormat: "feishu_text",
    filename: "feishu_input.txt",
    rawText: ""
  };
}

// Infers source format from a selected filename.
export function inferSourceFormatFromFilename(filename: string): SourceFormat {
  return filename.toLowerCase().endsWith(".jsonl") ? "canonical_jsonl" : "feishu_text";
}

// Resolves the browser API base URL, defaulting to same-origin Next proxy routes.
export function resolvePersonaMemoryApiBaseUrl(env: Record<string, string | undefined> = process.env): string {
  return env.NEXT_PUBLIC_PERSONA_MEMORY_API_BASE_URL ?? "";
}

// Builds an absolute or same-origin API URL from a route path.
export function buildApiUrl(path: string, apiBaseUrl: string): string {
  if (apiBaseUrl.length === 0) {
    return path;
  }

  return new URL(path, apiBaseUrl).toString();
}

// Validates browser-side required fields before hitting the API.
function validateImportForm(form: ImportFormState): ImportErrorState | undefined {
  if (form.workspaceMode === "existing" && form.workspaceId.trim().length === 0) {
    return {
      status: "error",
      errorCode: "CLIENT_VALIDATION_ERROR",
      message: "Enter a workspace id or switch to creating a new workspace."
    };
  }

  if (form.rawText.trim().length === 0) {
    return {
      status: "error",
      errorCode: "CLIENT_VALIDATION_ERROR",
      message: "Upload a source file or paste conversation text before importing."
    };
  }

  return undefined;
}

// Creates a durable workspace for first-run imports.
async function createImportWorkspace(
  fetcher: typeof fetch,
  apiBaseUrl: string,
  filename: string,
  now: () => Date
): Promise<{ status: "created"; workspace: WorkspaceRecord } | ImportErrorState> {
  const response = await postJson(fetcher, buildApiUrl("/api/workspaces", apiBaseUrl), {
    displayName: `Import ${filename} ${now().toISOString()}`
  });

  if (!response.ok) {
    return response.error;
  }

  try {
    return {
      status: "created",
      workspace: createWorkspaceResponseSchema.parse(response.body).workspace
    };
  } catch (error) {
    return responseParseError(error);
  }
}

// Posts JSON to the Product API and maps non-2xx responses into UI errors.
async function postJson(fetcher: typeof fetch, url: string, payload: unknown): Promise<JsonPostResult> {
  try {
    const response = await fetcher(url, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify(payload)
    });
    const body = await readResponseJson(response);

    if (!response.ok) {
      return {
        ok: false,
        error: apiErrorFromResponse(response.status, body)
      };
    }

    return { ok: true, body };
  } catch (error) {
    return {
      ok: false,
      error: {
        status: "error",
        errorCode: "API_UNAVAILABLE",
        message: error instanceof Error ? error.message : "Import API is unavailable."
      }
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

// Converts a Product API error envelope into a displayable import error.
function apiErrorFromResponse(statusCode: number, body: unknown): ImportErrorState {
  const envelope = body as ApiErrorEnvelope;
  const code = typeof envelope.error?.code === "string" ? envelope.error.code : "API_IMPORT_ERROR";
  const message = typeof envelope.error?.message === "string" ? envelope.error.message : `Import API returned ${statusCode}.`;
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
function responseParseError(error: unknown): ImportErrorState {
  return {
    status: "error",
    errorCode: "CLIENT_RESPONSE_PARSE_ERROR",
    message: error instanceof Error ? error.message : "Import API returned an unexpected response."
  };
}

// Chooses the filename sent to the Product API.
function normalizedFilename(filename: string, sourceFormat: SourceFormat): string {
  const trimmed = filename.trim();
  if (trimmed.length > 0) {
    return trimmed;
  }

  return sourceFormat === "canonical_jsonl" ? "conversation.jsonl" : "conversation.txt";
}
