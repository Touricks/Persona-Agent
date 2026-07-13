// Thin typed HTTP client for the Product API; the eval-harness must reach the product only through these public routes.
export interface EvalApiClientOptions {
  baseUrl: string;
  requestTimeoutMs?: number;
  serviceAccountToken?: string;
}

export interface EvalApiError {
  status: number;
  body: unknown;
}

// Minimal response shapes the driver consumes; full validation stays server-side behind the public contract.
export interface CreatedWorkspace {
  workspace: { id: string; displayName: string };
}

export interface ImportedSource {
  sourceDocument: { id: string; parseStatus: string; lifecycleStatus: string };
  speakerCount: number;
  canonicalMessageCount: number;
}

export interface SourceSpeakerList {
  sourceSpeakers: Array<{ id: string; sourceSpeakerLabel: string; messageCount: number }>;
  bindings: Array<{ sourceSpeakerId: string; workspaceRoleId?: string; action: string; status: string }>;
}

export interface WorkspaceRoleList {
  roles: Array<{ id: string; displayName: string; profileClass: "target" | "context" }>;
}

export interface SpeakerBindingDecisionInput {
  sourceSpeakerId: string;
  decision: "bind_existing_target" | "create_new_target" | "bind_existing_context" | "create_new_context" | "other";
  roleId?: string;
  displayName?: string;
}

export interface ConfirmedBindings {
  bindings: Array<{ sourceSpeakerId: string; workspaceRoleId?: string }>;
  workspaceRoles: Array<{ id: string; displayName: string; profileClass: "target" | "context" }>;
}

export interface StartedProfileBuild {
  run: { id: string; status: string };
}

// Dedicated Profile Build business status. It has no model effective input/output or Trace envelope.
export interface ProfileBuildRunStatus {
  run: { id: string; status: string; resultSummary: Record<string, unknown>; warnings: string[] };
  domainProgress: Array<{
    section: string;
    candidateCount: number;
    verifiedCount: number;
    rejectedCount: number;
  }>;
}

// Canonical Trace list metadata deliberately omits record/input/output/object-store fields. The eval
// harness uses its durable origin and usage facts only, then scopes locally to the Profile Build run.
export interface WorkspaceModelCallMetadataPage {
  modelCalls: Array<{
    modelCallId: string;
    origin: { profileBuildRunId?: string };
    tokenUsage?: {
      inputTokens?: number;
      cachedInputTokens?: number;
      outputTokens?: number;
      reasoningTokens?: number;
      totalTokens?: number;
    };
  }>;
  nextCursor?: string;
}

export interface ProfilePreview {
  [key: string]: unknown;
}

// Wraps fetch with base URL joining, JSON handling, timeout, and typed error envelopes.
export class EvalApiClient {
  private readonly baseUrl: string;
  private readonly requestTimeoutMs: number;
  private readonly serviceAccountToken: string | undefined;

  constructor(options: EvalApiClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/$/u, "");
    this.requestTimeoutMs = options.requestTimeoutMs ?? 30_000;
    this.serviceAccountToken = options.serviceAccountToken ?? process.env.EVAL_HARNESS_SERVICE_TOKEN;
  }

  // Probes the public health route; used as the pre-run API availability gate.
  async health(): Promise<boolean> {
    try {
      const response = await this.request("GET", "/api/system/health");
      return (response as { status?: string }).status === "ok";
    } catch {
      return false;
    }
  }

  // Creates one eval workspace; display name must respect the 15-character product limit.
  async createWorkspace(displayName: string): Promise<CreatedWorkspace> {
    return (await this.request("POST", "/api/workspaces", { displayName })) as CreatedWorkspace;
  }

  // Deletes one workspace; used by explicit cleanup, never automatically after failed runs.
  async deleteWorkspace(workspaceId: string): Promise<void> {
    await this.request("DELETE", `/api/workspaces/${workspaceId}`);
  }

  // Imports one conversation source file as raw text through the public import route.
  async importSource(workspaceId: string, input: { filename: string; rawText: string; sourceFormat: "feishu_text" | "canonical_jsonl" }): Promise<ImportedSource> {
    return (await this.request("POST", `/api/workspaces/${workspaceId}/sources`, {
      sourceKind: "uploaded_conversation",
      sourceFormat: input.sourceFormat,
      filename: input.filename,
      rawText: input.rawText
    })) as ImportedSource;
  }

  // Lists parsed speakers and current bindings for one source document.
  async listSourceSpeakers(workspaceId: string, sourceDocumentId: string): Promise<SourceSpeakerList> {
    return (await this.request("GET", `/api/workspaces/${workspaceId}/sources/${sourceDocumentId}/speakers`)) as SourceSpeakerList;
  }

  // Saves one binding draft per speaker, then commits the drafts for one source document.
  async confirmSpeakerBindings(workspaceId: string, sourceDocumentId: string, decisions: SpeakerBindingDecisionInput[]): Promise<ConfirmedBindings> {
    for (const { sourceSpeakerId, ...draftRequest } of decisions) {
      await this.request(
        "PUT",
        `/api/workspaces/${workspaceId}/sources/${sourceDocumentId}/speakers/${sourceSpeakerId}/binding-draft`,
        draftRequest
      );
    }

    return (await this.request("POST", `/api/workspaces/${workspaceId}/sources/${sourceDocumentId}/speaker-bindings`, {})) as ConfirmedBindings;
  }

  // Lists the workspace role registry.
  async listRoles(workspaceId: string): Promise<WorkspaceRoleList> {
    return (await this.request("GET", `/api/workspaces/${workspaceId}/roles`)) as WorkspaceRoleList;
  }

  // Starts one queued profile build run.
  async startProfileBuild(
    workspaceId: string,
    input: {
      sourceDocumentIds: string[];
      targetRoleIds: string[];
      contextRoleIds?: string[];
      otherRoleIds?: string[];
      policyVersion: string;
      promptVersion: string;
      modelRef?: string;
    }
  ): Promise<StartedProfileBuild> {
    return (await this.request("POST", `/api/workspaces/${workspaceId}/profile-builds`, input)) as StartedProfileBuild;
  }

  // Reads the narrow Profile Build business status used for polling. This replaces the retired broad
  // Profile Trace envelope and cannot return provider requests/responses.
  async getProfileBuildRunStatus(workspaceId: string, profileBuildRunId: string): Promise<ProfileBuildRunStatus> {
    return (await this.request("GET", `/api/workspaces/${workspaceId}/profile-builds/${profileBuildRunId}/status`)) as ProfileBuildRunStatus;
  }

  // Reads every cursor page of the canonical body-free metadata list and retains only calls whose durable
  // origin belongs to this run. There is intentionally no legacy route, retired provider-sink reader, or local
  // artifact fallback. A repeated cursor is rejected instead of spinning on a malformed API response.
  async listProfileBuildModelCallMetadata(workspaceId: string, profileBuildRunId: string): Promise<WorkspaceModelCallMetadataPage["modelCalls"]> {
    const matching: WorkspaceModelCallMetadataPage["modelCalls"] = [];
    const seenCursors = new Set<string>();
    let cursor: string | undefined;
    do {
      const query = cursor === undefined ? "" : `?cursor=${encodeURIComponent(cursor)}`;
      const page = (await this.request("GET", `/api/workspaces/${workspaceId}/trace/model-calls${query}`)) as WorkspaceModelCallMetadataPage;
      matching.push(...page.modelCalls.filter((modelCall) => modelCall.origin.profileBuildRunId === profileBuildRunId));
      cursor = page.nextCursor;
      if (cursor !== undefined) {
        if (seenCursors.has(cursor)) {
          throw new Error("Canonical Trace list repeated a cursor while collecting Profile Build model-call metadata.");
        }
        seenCursors.add(cursor);
      }
    } while (cursor !== undefined);
    return matching;
  }

  // Reads the active or role-scoped PersonaDocument preview read model.
  async getProfilePreview(workspaceId: string, targetRoleId?: string): Promise<ProfilePreview> {
    const query = targetRoleId === undefined ? "" : `?targetRoleId=${encodeURIComponent(targetRoleId)}`;
    return (await this.request("GET", `/api/workspaces/${workspaceId}/profile-preview${query}`)) as ProfilePreview;
  }

  // Issues one JSON request and throws a typed error object on non-2xx responses.
  private async request(method: string, path: string, body?: unknown): Promise<unknown> {
    const response = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: {
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        ...(this.serviceAccountToken === undefined ? {} : { authorization: `Bearer ${this.serviceAccountToken}` })
      },
      body: body === undefined ? null : JSON.stringify(body),
      signal: AbortSignal.timeout(this.requestTimeoutMs)
    });
    const text = await response.text();
    const parsed: unknown = text.length === 0 ? undefined : JSON.parse(text);
    if (!response.ok) {
      throw Object.assign(new Error(`Product API ${method} ${path} failed with ${response.status}`), {
        status: response.status,
        body: parsed
      });
    }

    return parsed;
  }
}
