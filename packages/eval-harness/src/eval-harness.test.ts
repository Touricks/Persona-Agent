// Unit tests for eval-harness manifest, run-store resume, report assembly, and workspace naming.
// Boundary policy: only the filesystem (temp dirs) is touched; no product module or API handler is mocked.
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { evalDatasetManifestSchema, type EvalRunRecord } from "@persona-memory/contracts/eval";
import {
  datasetChecksum,
  generateDatasetManifest,
  loadDatasetManifest,
  scanDatasetSourceFiles,
  verifyDatasetChecksum
} from "./manifest";
import { workspaceDisplayName } from "./pipeline-driver";
import { assembleEvalReport } from "./report";
import { RunStore } from "./run-store";

let tempRoot: string;

beforeEach(() => {
  tempRoot = mkdtempSync(join(tmpdir(), "eval-harness-test-"));
});

afterEach(() => {
  rmSync(tempRoot, { recursive: true, force: true });
});

// Creates a minimal dataset root with deterministic source files.
function writeDatasetFixture(): string {
  const datasetRoot = join(tempRoot, "dataset");
  mkdirSync(join(datasetRoot, "sources"), { recursive: true });
  writeFileSync(join(datasetRoot, "sources", "1601-chapter0-feishu.txt"), "菈乌玛 00:00:00\n你好。\n", "utf8");
  writeFileSync(join(datasetRoot, "sources", "1601-chapter1-feishu.txt"), "派蒙 00:00:00\n嘿！\n", "utf8");
  return datasetRoot;
}

// Returns a schema-valid run record fixture for store and report tests.
function runRecordFixture(runId: string, buildStatus: "completed" | "failed"): EvalRunRecord {
  return {
    runId,
    datasetId: "genshin-multisource",
    datasetChecksum: "a".repeat(64),
    roleKey: "laoma",
    provider: "real",
    apiBaseUrl: "http://127.0.0.1:8787",
    policyVersion: "persona-memory-v10-p0",
    promptVersion: "prompt.profile-build.p0",
    sourceDocumentIds: ["sd_1"],
    targetRoleIds: ["role_1"],
    contextRoleIds: [],
    otherRoleIds: [],
    buildStatus,
    startedAt: "2026-07-03T00:00:00.000Z",
    stages: [{ stage: "workspace_created", at: "2026-07-03T00:00:01.000Z" }]
  };
}

test("scans sources deterministically and derives a stable dataset checksum", () => {
  const datasetRoot = writeDatasetFixture();
  const files = scanDatasetSourceFiles(datasetRoot);
  expect(files.map((file) => file.path)).toEqual(["sources/1601-chapter0-feishu.txt", "sources/1601-chapter1-feishu.txt"]);
  expect(files.every((file) => /^[0-9a-f]{64}$/u.test(file.sha256))).toBe(true);
  expect(datasetChecksum(files)).toBe(datasetChecksum(scanDatasetSourceFiles(datasetRoot)));
});

test("generates a schema-valid manifest and preserves hand-edited roles on regeneration", () => {
  const datasetRoot = writeDatasetFixture();
  const first = generateDatasetManifest({ datasetRoot, datasetId: "genshin-multisource", generatedAt: "2026-07-03T00:00:00.000Z" });
  expect(evalDatasetManifestSchema.parse(first).files).toHaveLength(2);
  expect(first.roles).toEqual([]);

  const manifestPath = join(datasetRoot, "dataset.manifest.json");
  const edited = JSON.parse(readFileSync(manifestPath, "utf8")) as Record<string, unknown>;
  edited.roles = [
    {
      roleKey: "laoma",
      displayName: "菈乌玛",
      profileClass: "target",
      speakerAliases: ["菈乌玛"],
      sourceRefs: ["sources/1601-chapter0-feishu.txt"]
    }
  ];
  writeFileSync(manifestPath, JSON.stringify(edited, null, 2), "utf8");

  const regenerated = generateDatasetManifest({ datasetRoot, datasetId: "ignored", generatedAt: "2026-07-03T01:00:00.000Z" });
  expect(regenerated.datasetId).toBe("genshin-multisource");
  expect(regenerated.roles).toHaveLength(1);
  expect(regenerated.roles[0]?.roleKey).toBe("laoma");
  expect(regenerated.generatedAt).toBe("2026-07-03T01:00:00.000Z");
});

test("verifyDatasetChecksum rejects byte drift in dataset sources", () => {
  const datasetRoot = writeDatasetFixture();
  generateDatasetManifest({ datasetRoot, datasetId: "genshin-multisource", generatedAt: "2026-07-03T00:00:00.000Z" });
  const manifest = loadDatasetManifest(datasetRoot);
  verifyDatasetChecksum(datasetRoot, manifest);

  writeFileSync(join(datasetRoot, "sources", "1601-chapter0-feishu.txt"), "菈乌玛 00:00:00\n改动了。\n", "utf8");
  expect(() => verifyDatasetChecksum(datasetRoot, manifest)).toThrow(/checksum mismatch/u);
});

test("run store persists records, resumes stages, and stores artifacts", () => {
  const runsRoot = join(tempRoot, "runs");
  const store = new RunStore({ runsRoot, runId: "run-1" });
  expect(store.loadRecord()).toBeUndefined();

  const record = runRecordFixture("run-1", "completed");
  store.saveRecord(record);
  const reloaded = store.loadRecord();
  expect(reloaded?.runId).toBe("run-1");
  expect(store.hasStage(reloaded, "workspace_created")).toBe(true);
  expect(store.hasStage(reloaded, "build_started")).toBe(false);

  const appended = store.appendStage(record, "sources_imported", "2026-07-03T00:00:02.000Z", { sourceDocumentIds: ["sd_1"] });
  expect(store.hasStage(store.loadRecord(), "sources_imported")).toBe(true);
  expect(appended.stages).toHaveLength(2);

  store.saveArtifact("import-1", { ok: true });
  expect(store.loadArtifact("import-1")).toEqual({ ok: true });
  expect(store.loadArtifact("missing")).toBeUndefined();
});

test("assembles a schema-valid report with build completion metrics and summary", () => {
  const datasetRoot = writeDatasetFixture();
  const manifest = generateDatasetManifest({ datasetRoot, datasetId: "genshin-multisource", generatedAt: "2026-07-03T00:00:00.000Z" });
  const { report, reportDir } = assembleEvalReport({
    reportsRoot: join(tempRoot, "reports"),
    reportId: "202607030001-genshin-multisource-build",
    generatedAt: "2026-07-03T00:01:00.000Z",
    manifest,
    provider: "real",
    policyVersion: "persona-memory-v10-p0",
    promptVersion: "prompt.profile-build.p0",
    runs: [runRecordFixture("run-1", "completed"), runRecordFixture("run-2", "failed")]
  });

  expect(report.metrics.buildCompletion).toEqual({ attempted: 2, completed: 1, completedNoDelta: 0, failed: 1 });
  expect(existsSync(join(reportDir, "eval-report.json"))).toBe(true);
  const summary = readFileSync(join(reportDir, "summary.md"), "utf8");
  expect(summary).toContain("run-1");
  expect(summary).toContain("failed");
});

test("workspace display names always respect the 15-character product limit", () => {
  expect(workspaceDisplayName("laoma", "genshin-multisource-laoma-202607031200-3").length).toBeLessThanOrEqual(15);
  expect(workspaceDisplayName("a-very-long-role-key", "ds-a-very-long-role-key-tag-12").length).toBeLessThanOrEqual(15);
  expect(workspaceDisplayName("laoma", "ds-laoma-t-1")).toBe("ev-laoma-1");
});
