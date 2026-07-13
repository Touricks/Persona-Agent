// Drives import → binding → role class → build → preview for one dataset role through public Product API routes only.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { EvalDatasetManifest, EvalProviderMode, EvalRunRecord } from "@persona-memory/contracts/eval";
import { EvalApiClient, type SpeakerBindingDecisionInput } from "./api-client";
import type { RunStore } from "./run-store";

export const terminalBuildStatuses = new Set(["completed", "completed_no_delta", "completed_partial", "failed", "cancelled"]);

export interface BuildPipelineInput {
  client: EvalApiClient;
  store: RunStore;
  manifest: EvalDatasetManifest;
  datasetRoot: string;
  roleKey: string;
  runId: string;
  provider: EvalProviderMode;
  apiBaseUrl: string;
  policyVersion: string;
  promptVersion: string;
  modelRef?: string;
  pollIntervalMs?: number;
  buildTimeoutMs?: number;
  log?: (message: string) => void;
}

// Runs (or resumes) the full build pipeline for one role and returns the final run record.
export async function runBuildPipeline(input: BuildPipelineInput): Promise<EvalRunRecord> {
  const log = input.log ?? (() => undefined);
  const role = requireManifestRole(input.manifest, input.roleKey);
  let record = input.store.loadRecord() ?? initialRunRecord(input);

  if (!input.store.hasStage(record, "workspace_created")) {
    const displayName = workspaceDisplayName(input.roleKey, input.runId);
    const created = await input.client.createWorkspace(displayName);
    record = { ...record, workspaceId: created.workspace.id, workspaceDisplayName: displayName };
    record = input.store.appendStage(record, "workspace_created", nowIso(), { workspaceId: created.workspace.id });
    log(`workspace ${created.workspace.id} created as '${displayName}'`);
  }
  const workspaceId = requireWorkspaceId(record);

  if (!input.store.hasStage(record, "sources_imported")) {
    const sourceDocumentIds: string[] = [];
    for (const sourceRef of role.sourceRefs) {
      const rawText = readFileSync(join(input.datasetRoot, sourceRef), "utf8");
      const imported = await input.client.importSource(workspaceId, {
        filename: sourceRef.split("/").at(-1) ?? sourceRef,
        rawText,
        sourceFormat: input.manifest.sourceFormat
      });
      sourceDocumentIds.push(imported.sourceDocument.id);
      input.store.saveArtifact(`import-${sourceDocumentIds.length}`, imported);
      log(`imported ${sourceRef} → ${imported.sourceDocument.id} (${imported.canonicalMessageCount} messages)`);
    }
    record = { ...record, sourceDocumentIds };
    record = input.store.appendStage(record, "sources_imported", nowIso(), { sourceDocumentIds });
  }

  if (!input.store.hasStage(record, "bindings_confirmed")) {
    record = await confirmBindingsForAllSources(input, record, workspaceId);
  }

  if (!input.store.hasStage(record, "build_started")) {
    const started = await input.client.startProfileBuild(workspaceId, {
      sourceDocumentIds: record.sourceDocumentIds,
      targetRoleIds: record.targetRoleIds,
      ...(record.contextRoleIds.length === 0 ? {} : { contextRoleIds: record.contextRoleIds }),
      ...(record.otherRoleIds.length === 0 ? {} : { otherRoleIds: record.otherRoleIds }),
      policyVersion: input.policyVersion,
      promptVersion: input.promptVersion,
      ...(input.modelRef === undefined ? {} : { modelRef: input.modelRef })
    });
    record = { ...record, profileBuildRunId: started.run.id, buildStatus: parseBuildStatus(started.run.status) };
    record = input.store.appendStage(record, "build_started", nowIso(), { profileBuildRunId: started.run.id });
    log(`profile build ${started.run.id} started`);
  }

  if (!input.store.hasStage(record, "build_finished")) {
    record = await pollBuildUntilTerminal(input, record, workspaceId);
  }

  if (!input.store.hasStage(record, "preview_fetched")) {
    if (record.buildStatus === "completed" || record.buildStatus === "completed_no_delta") {
      const targetRoleId = record.targetRoleIds[0];
      const preview = await input.client.getProfilePreview(workspaceId, targetRoleId);
      input.store.saveArtifact("persona-document-preview", preview);
      record = input.store.appendStage(record, "preview_fetched", nowIso(), { targetRoleId });
      log("persona document preview saved");
    } else {
      record = input.store.appendStage(record, "preview_fetched", nowIso(), { skipped: true, buildStatus: record.buildStatus });
      log(`preview skipped because build status is ${record.buildStatus}`);
    }
  }

  if (record.finishedAt === undefined) {
    const finishedAt = nowIso();
    record = {
      ...record,
      finishedAt,
      wallClockMs: Math.max(0, Date.parse(finishedAt) - Date.parse(record.startedAt))
    };
    input.store.saveRecord(record);
  }
  return record;
}

// Confirms speaker bindings for every imported source using manifest aliases and the unmatched-speaker policy.
async function confirmBindingsForAllSources(input: BuildPipelineInput, record: EvalRunRecord, workspaceId: string): Promise<EvalRunRecord> {
  const log = input.log ?? (() => undefined);
  const role = requireManifestRole(input.manifest, input.roleKey);
  const aliasSet = new Set(role.speakerAliases);
  const roleIdByDisplayName = new Map<string, { id: string; profileClass: "target" | "context" }>();
  for (const existing of (await input.client.listRoles(workspaceId)).roles) {
    roleIdByDisplayName.set(existing.displayName, { id: existing.id, profileClass: existing.profileClass });
  }

  for (const sourceDocumentId of record.sourceDocumentIds) {
    const speakerList = await input.client.listSourceSpeakers(workspaceId, sourceDocumentId);
    const decisions: SpeakerBindingDecisionInput[] = speakerList.sourceSpeakers.map((speaker) => {
      if (aliasSet.has(speaker.sourceSpeakerLabel)) {
        const bound = roleIdByDisplayName.get(role.displayName);
        return bound === undefined
          ? { sourceSpeakerId: speaker.id, decision: "create_new_target", displayName: role.displayName }
          : { sourceSpeakerId: speaker.id, decision: "bind_existing_target", roleId: bound.id };
      }
      if (input.manifest.unmatchedSpeakerPolicy === "other") {
        return { sourceSpeakerId: speaker.id, decision: "other" };
      }
      const bound = roleIdByDisplayName.get(speaker.sourceSpeakerLabel);
      return bound === undefined
        ? { sourceSpeakerId: speaker.id, decision: "create_new_context", displayName: speaker.sourceSpeakerLabel }
        : { sourceSpeakerId: speaker.id, decision: "bind_existing_context", roleId: bound.id };
    });

    const confirmed = await input.client.confirmSpeakerBindings(workspaceId, sourceDocumentId, decisions);
    for (const workspaceRole of confirmed.workspaceRoles) {
      roleIdByDisplayName.set(workspaceRole.displayName, { id: workspaceRole.id, profileClass: workspaceRole.profileClass });
    }
    log(`bindings confirmed for source ${sourceDocumentId} (${decisions.length} speakers)`);
  }

  const targetRoleIds: string[] = [];
  const contextRoleIds: string[] = [];
  for (const [displayName, entry] of roleIdByDisplayName) {
    if (displayName === role.displayName) {
      targetRoleIds.push(entry.id);
    } else if (entry.profileClass === "context") {
      contextRoleIds.push(entry.id);
    }
  }
  if (targetRoleIds.length === 0) {
    throw new Error(`No target role was bound for '${role.displayName}'; check manifest speakerAliases against source speakers.`);
  }

  const next: EvalRunRecord = { ...record, targetRoleIds, contextRoleIds, otherRoleIds: [] };
  return input.store.appendStage(next, "bindings_confirmed", nowIso(), {
    targetRoleIds,
    contextRoleCount: contextRoleIds.length
  });
}

// Polls narrow Profile Build business status until terminal. Once terminal, it saves that safe
// business summary plus the canonical model-call metadata for this run; neither artifact contains
// provider input/output or a retired Trace envelope.
async function pollBuildUntilTerminal(input: BuildPipelineInput, record: EvalRunRecord, workspaceId: string): Promise<EvalRunRecord> {
  const log = input.log ?? (() => undefined);
  const pollIntervalMs = input.pollIntervalMs ?? 5_000;
  const buildTimeoutMs = input.buildTimeoutMs ?? 10 * 60_000;
  const profileBuildRunId = record.profileBuildRunId;
  if (profileBuildRunId === undefined) {
    throw new Error("Cannot poll build status before build_started stage.");
  }

  const deadline = Date.now() + buildTimeoutMs;
  for (;;) {
    const buildStatus = await input.client.getProfileBuildRunStatus(workspaceId, profileBuildRunId);
    const status = parseBuildStatus(buildStatus.run.status);
    if (terminalBuildStatuses.has(status)) {
      input.store.saveArtifact("profile-build-status", buildStatus);
      input.store.saveArtifact(
        "profile-build-model-calls",
        await input.client.listProfileBuildModelCallMetadata(workspaceId, profileBuildRunId)
      );
      const next: EvalRunRecord = { ...record, buildStatus: status };
      log(`profile build ${profileBuildRunId} finished with status ${status}`);
      return input.store.appendStage(next, "build_finished", nowIso(), { buildStatus: status });
    }
    if (Date.now() >= deadline) {
      throw new Error(`Profile build ${profileBuildRunId} did not reach a terminal status within ${buildTimeoutMs}ms (last: ${status}).`);
    }
    await sleep(pollIntervalMs);
  }
}

// Builds the initial run record before any stage has completed.
function initialRunRecord(input: BuildPipelineInput): EvalRunRecord {
  return {
    runId: input.runId,
    datasetId: input.manifest.datasetId,
    datasetChecksum: input.manifest.checksum,
    roleKey: input.roleKey,
    provider: input.provider,
    apiBaseUrl: input.apiBaseUrl,
    policyVersion: input.policyVersion,
    promptVersion: input.promptVersion,
    ...(input.modelRef === undefined ? {} : { modelRef: input.modelRef }),
    sourceDocumentIds: [],
    targetRoleIds: [],
    contextRoleIds: [],
    otherRoleIds: [],
    startedAt: nowIso(),
    stages: []
  };
}

// Resolves one manifest role by roleKey or fails with an actionable message.
function requireManifestRole(manifest: EvalDatasetManifest, roleKey: string): EvalDatasetManifest["roles"][number] {
  const role = manifest.roles.find((entry) => entry.roleKey === roleKey);
  if (role === undefined) {
    throw new Error(`Role '${roleKey}' is not defined in the dataset manifest (available: ${manifest.roles.map((entry) => entry.roleKey).join(", ") || "none"}).`);
  }

  return role;
}

// Derives a workspace display name within the 15-character product limit.
export function workspaceDisplayName(roleKey: string, runId: string): string {
  const seq = runId.split("-").at(-1) ?? "1";
  return `ev-${roleKey}`.slice(0, 15 - seq.length - 1).concat(`-${seq}`);
}

// Narrows an API-provided status string to the known build status vocabulary.
function parseBuildStatus(status: string): "queued" | "running" | "completed" | "completed_no_delta" | "completed_partial" | "failed" | "cancelled" {
  if (
    status === "queued" ||
    status === "running" ||
    status === "completed" ||
    status === "completed_no_delta" ||
    status === "completed_partial" ||
    status === "failed" ||
    status === "cancelled"
  ) {
    return status;
  }

  throw new Error(`Unknown profile build status '${status}' returned by Product API.`);
}

// Requires the workspace id recorded by the workspace_created stage.
function requireWorkspaceId(record: EvalRunRecord): string {
  if (record.workspaceId === undefined) {
    throw new Error("Run record is missing workspaceId after workspace_created stage.");
  }

  return record.workspaceId;
}

// ISO timestamp helper shared by stage records.
function nowIso(): string {
  return new Date().toISOString();
}

// Promise-based sleep for polling loops.
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}
