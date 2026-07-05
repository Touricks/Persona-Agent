// Client-side source import helpers for the PersonaMemory workbench.
import {
  conversationSourceImportResponseSchema,
  type ConversationSourceImportRequest,
  type ConversationSourceImportResponse,
  type SourceFormat
} from "@persona-memory/contracts";
import { buildWebApiUrl, resolvePersonaMemoryWebApiBaseUrl } from "../workspaces/workspace-client";

export interface ImportFormState {
  sourceFormat: SourceFormat;
  filename: string;
  rawText: string;
}

export interface ImportSuccessState {
  status: "success";
  workspaceId: string;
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
  workspaceId: string,
  form: ImportFormState,
  options: SubmitConversationImportOptions = {}
): Promise<ImportSubmissionResult> {
  const validationError = validateImportForm(workspaceId, form);
  if (validationError !== undefined) {
    return validationError;
  }

  let rawText = form.rawText;
  if (form.sourceFormat === "canonical_jsonl") {
    const prepared = prepareCanonicalRawText(form.rawText);
    if ("status" in prepared) {
      return prepared;
    }
    rawText = prepared.rawText;
  }

  const fetcher = options.fetcher ?? fetch;
  const apiBaseUrl = options.apiBaseUrl ?? resolvePersonaMemoryWebApiBaseUrl();
  const filename = normalizedFilename(form.filename, form.sourceFormat);
  const normalizedWorkspaceId = workspaceId.trim();
  const importResult = await postJson(
    fetcher,
    buildWebApiUrl(`/api/workspaces/${encodeURIComponent(normalizedWorkspaceId)}/sources`, apiBaseUrl),
    {
      sourceKind: "uploaded_conversation",
      sourceFormat: form.sourceFormat,
      filename,
      rawText
    } satisfies ConversationSourceImportRequest
  );

  if (!importResult.ok) {
    return importResult.error;
  }

  try {
    return {
      status: "success",
      workspaceId: normalizedWorkspaceId,
      importResponse: conversationSourceImportResponseSchema.parse(importResult.body)
    };
  } catch (error) {
    return responseParseError(error);
  }
}

// Builds a default form state for the import page.
export function createInitialImportFormState(): ImportFormState {
  return {
    sourceFormat: "feishu_text",
    filename: "feishu_input.txt",
    rawText: ""
  };
}

// Infers source format from a selected filename.
export function inferSourceFormatFromFilename(filename: string): SourceFormat {
  return filename.toLowerCase().endsWith(".jsonl") ? "canonical_jsonl" : "feishu_text";
}

// Pre-normalizes pasted canonical JSONL before submission: strips surrounding
// markdown code fences left by AI agents and rejects top-level JSON arrays with
// an actionable client error. Field-level validation stays server-side in
// persona-core's normalizeCanonicalJsonl, which remains the authoritative gate.
export function prepareCanonicalRawText(rawText: string): { rawText: string } | ImportErrorState {
  const stripped = stripMarkdownCodeFences(rawText.trim());

  if (looksLikeTopLevelJsonArray(stripped)) {
    return {
      status: "error",
      errorCode: "CLIENT_VALIDATION_ERROR",
      message:
        "Canonical JSONL requires one JSON object per line, not a JSON array. Use the conversion prompt to reformat the file, then import again."
    };
  }

  return { rawText: stripped };
}

// Removes a single pair of surrounding markdown code fences (``` / ```jsonl / ```json).
function stripMarkdownCodeFences(text: string): string {
  const fenced = /^```[^\n]*\n([\s\S]*?)\n?```$/.exec(text);
  return fenced?.[1] === undefined ? text : fenced[1].trim();
}

// Detects pasted content that is a top-level JSON array instead of JSON Lines.
function looksLikeTopLevelJsonArray(text: string): boolean {
  if (!text.startsWith("[")) {
    return false;
  }

  try {
    return Array.isArray(JSON.parse(text));
  } catch {
    // Multi-line arrays fail single JSON.parse only when malformed; a leading
    // "[" with a trailing "]" is still treated as an array paste mistake.
    return text.endsWith("]");
  }
}

// Validates browser-side required fields before hitting the API.
function validateImportForm(workspaceId: string, form: ImportFormState): ImportErrorState | undefined {
  if (workspaceId.trim().length === 0) {
    return {
      status: "error",
      errorCode: "CLIENT_VALIDATION_ERROR",
      message: "Select a workspace before importing a source."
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
