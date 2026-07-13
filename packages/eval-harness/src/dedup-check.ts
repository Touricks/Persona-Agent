// Dedup acceptance scenario: importing the same source twice into one workspace must end completed_no_delta.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { EvalDatasetManifest } from "@persona-memory/contracts/eval";
import { EvalApiClient, type SpeakerBindingDecisionInput } from "./api-client";

export interface DedupCheckInput {
  client: EvalApiClient;
  manifest: EvalDatasetManifest;
  datasetRoot: string;
  roleKey: string;
  policyVersion: string;
  promptVersion: string;
  pollIntervalMs?: number;
  buildTimeoutMs?: number;
  log?: (message: string) => void;
}

export interface DedupCheckRoundResult {
  profileBuildRunId: string;
  status: string;
  mergeStrategies: unknown;
  mergePolicyVersion: unknown;
}

export interface DedupCheckResult {
  workspaceId: string;
  sourceRef: string;
  rounds: DedupCheckRoundResult[];
  passed: boolean;
}

const terminalStatuses = new Set(["completed", "completed_no_delta", "completed_partial", "failed", "cancelled"]);

// Runs two identical-import builds in one workspace and verifies the second run produces no delta.
export async function runDedupCheck(input: DedupCheckInput): Promise<DedupCheckResult> {
  const log = input.log ?? (() => undefined);
  const role = requireRole(input.manifest, input.roleKey);
  const sourceRef = role.sourceRefs[0];
  if (sourceRef === undefined) {
    throw new Error(`Role '${input.roleKey}' has no sourceRefs for the dedup scenario.`);
  }
  const rawText = readFileSync(join(input.datasetRoot, sourceRef), "utf8");
  const workspace = await input.client.createWorkspace(dedupWorkspaceName());
  const workspaceId = workspace.workspace.id;
  log(`dedup workspace ${workspaceId} created`);

  const rounds: DedupCheckRoundResult[] = [];
  for (let round = 1; round <= 2; round += 1) {
    const roundResult = await runDedupRound(input, workspaceId, role, sourceRef, rawText, round);
    rounds.push(roundResult);
    log(`round ${round}: run ${roundResult.profileBuildRunId} → ${roundResult.status}`);
  }

  const passed = rounds[0]?.status === "completed" && rounds[1]?.status === "completed_no_delta";
  return { workspaceId, sourceRef, rounds, passed };
}

// Imports one copy of the source, confirms bindings, and drives one build to a terminal status.
async function runDedupRound(
  input: DedupCheckInput,
  workspaceId: string,
  role: EvalDatasetManifest["roles"][number],
  sourceRef: string,
  rawText: string,
  round: number
): Promise<DedupCheckRoundResult> {
  const imported = await input.client.importSource(workspaceId, {
    filename: `dedup-round${round}-${sourceRef.split("/").at(-1) ?? sourceRef}`,
    rawText,
    sourceFormat: input.manifest.sourceFormat
  });
  await confirmDedupBindings(input, workspaceId, imported.sourceDocument.id, role);

  const roles = (await input.client.listRoles(workspaceId)).roles;
  const targetRoleIds = roles.filter((entry) => entry.profileClass === "target").map((entry) => entry.id);
  const contextRoleIds = roles.filter((entry) => entry.profileClass === "context").map((entry) => entry.id);
  const started = await input.client.startProfileBuild(workspaceId, {
    sourceDocumentIds: [imported.sourceDocument.id],
    targetRoleIds,
    ...(contextRoleIds.length === 0 ? {} : { contextRoleIds }),
    policyVersion: input.policyVersion,
    promptVersion: input.promptVersion
  });

  const pollIntervalMs = input.pollIntervalMs ?? 3000;
  const buildTimeoutMs = input.buildTimeoutMs ?? 300_000;
  const startedAt = Date.now();
  while (Date.now() - startedAt < buildTimeoutMs) {
    await new Promise((resolveSleep) => setTimeout(resolveSleep, pollIntervalMs));
    const buildStatus = await input.client.getProfileBuildRunStatus(workspaceId, started.run.id);
    if (terminalStatuses.has(buildStatus.run.status)) {
      return {
        profileBuildRunId: started.run.id,
        status: buildStatus.run.status,
        mergeStrategies: buildStatus.run.resultSummary.mergeStrategies ?? null,
        mergePolicyVersion: buildStatus.run.resultSummary.mergePolicyVersion ?? null
      };
    }
  }

  return { profileBuildRunId: started.run.id, status: "timeout", mergeStrategies: null, mergePolicyVersion: null };
}

// Confirms speaker bindings for one dedup source using manifest aliases and the unmatched-speaker policy.
async function confirmDedupBindings(
  input: DedupCheckInput,
  workspaceId: string,
  sourceDocumentId: string,
  role: EvalDatasetManifest["roles"][number]
): Promise<void> {
  const aliasSet = new Set(role.speakerAliases);
  const roleIdByDisplayName = new Map<string, string>();
  for (const existing of (await input.client.listRoles(workspaceId)).roles) {
    roleIdByDisplayName.set(existing.displayName, existing.id);
  }

  const speakerList = await input.client.listSourceSpeakers(workspaceId, sourceDocumentId);
  const decisions: SpeakerBindingDecisionInput[] = speakerList.sourceSpeakers.map((speaker) => {
    if (aliasSet.has(speaker.sourceSpeakerLabel)) {
      const boundRoleId = roleIdByDisplayName.get(role.displayName);
      return boundRoleId === undefined
        ? { sourceSpeakerId: speaker.id, decision: "create_new_target", displayName: role.displayName }
        : { sourceSpeakerId: speaker.id, decision: "bind_existing_target", roleId: boundRoleId };
    }
    if (input.manifest.unmatchedSpeakerPolicy === "other") {
      return { sourceSpeakerId: speaker.id, decision: "other" };
    }
    const boundRoleId = roleIdByDisplayName.get(speaker.sourceSpeakerLabel);
    return boundRoleId === undefined
      ? { sourceSpeakerId: speaker.id, decision: "create_new_context", displayName: speaker.sourceSpeakerLabel }
      : { sourceSpeakerId: speaker.id, decision: "bind_existing_context", roleId: boundRoleId };
  });
  await input.client.confirmSpeakerBindings(workspaceId, sourceDocumentId, decisions);
}

// Resolves one manifest role by roleKey or fails with an actionable message.
function requireRole(manifest: EvalDatasetManifest, roleKey: string): EvalDatasetManifest["roles"][number] {
  const role = manifest.roles.find((entry) => entry.roleKey === roleKey);
  if (role === undefined) {
    throw new Error(`Role key '${roleKey}' is not in the dataset manifest.`);
  }

  return role;
}

// Builds a 15-character-safe dedup workspace display name.
function dedupWorkspaceName(): string {
  return `dedup${String(Date.now()).slice(-8)}`;
}
