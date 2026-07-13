// Unit tests for eval-harness manifest, run-store resume, report assembly, workspace naming,
// embedding client caching, drift analysis, and human calibration pack/score helpers.
// Boundary policy: only the filesystem (temp dirs) and the external embedding provider (injected
// fetch) are mocked; no product module or API handler is mocked.
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { evalDatasetManifestSchema, evalReportSchema, type EvalRunRecord } from "@persona-memory/contracts/eval";
import {
  buildCalibrationResult,
  parsePackAnnotations,
  renderCalibrationPackMarkdown,
  sampleCalibrationPairs,
  searchBestThreshold
} from "./calibration";
import { cosineSimilarity, EmbeddingClient, resolveEmbeddingEnv } from "./embedding-client";
import {
  analyzeProfileBuildDrift,
  createEmbeddingScorer,
  createLocalNgramScorer,
  embeddingCosineMethod,
  localNgramMethod,
  type DriftAlignedPair
} from "./evaluators/drift";
import {
  analyzeExtractionQuality,
  evaluateRecallGate,
  renderExtractionQualityMarkdown,
  type ExtractionQualityMetrics,
  type ExtractionQualityReport
} from "./evaluators/extraction-quality";
import {
  datasetChecksum,
  generateDatasetManifest,
  loadDatasetManifest,
  scanDatasetSourceFiles,
  verifyDatasetChecksum
} from "./manifest";
import { workspaceDisplayName } from "./pipeline-driver";
import { EvalApiClient } from "./api-client";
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
    promptVersion: "profile-extract-section-v1",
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

test("eval API client pages canonical body-free model-call metadata and stops when nextCursor is absent", async () => {
  const requests: string[] = [];
  vi.stubGlobal("fetch", async (url: URL | string) => {
    const requestUrl = String(url);
    requests.push(requestUrl);
    const isSecondPage = requestUrl.includes("cursor=cursor-1");
    return new Response(JSON.stringify({
      modelCalls: isSecondPage
        ? [{ modelCallId: "wmc_match_2", origin: { profileBuildRunId: "run_build_1" }, tokenUsage: { totalTokens: 7 } }]
        : [
            { modelCallId: "wmc_match_1", origin: { profileBuildRunId: "run_build_1" }, tokenUsage: { totalTokens: 5 } },
            { modelCallId: "wmc_other", origin: { profileBuildRunId: "run_other" }, tokenUsage: { totalTokens: 11 } }
          ],
      ...(isSecondPage ? {} : { nextCursor: "cursor-1" }),
      availability: { state: "current", detail: { retention: { reason: null, unavailableCount: 0 } } }
    }), { status: 200, headers: { "content-type": "application/json" } });
  });
  try {
    const modelCalls = await new EvalApiClient({ baseUrl: "http://api.test" }).listProfileBuildModelCallMetadata("workspace_1", "run_build_1");
    expect(modelCalls.map((modelCall) => modelCall.modelCallId)).toEqual(["wmc_match_1", "wmc_match_2"]);
    expect(requests).toEqual([
      "http://api.test/api/workspaces/workspace_1/trace/model-calls",
      "http://api.test/api/workspaces/workspace_1/trace/model-calls?cursor=cursor-1"
    ]);
    expect(JSON.stringify(modelCalls)).not.toContain("input");
    expect(JSON.stringify(modelCalls)).not.toContain("output");
  } finally {
    vi.unstubAllGlobals();
  }
});

test("assembles a schema-valid report with build completion metrics and summary", () => {
  const datasetRoot = writeDatasetFixture();
  const manifest = generateDatasetManifest({ datasetRoot, datasetId: "genshin-multisource", generatedAt: "2026-07-03T00:00:00.000Z" });
  const runsRoot = join(tempRoot, "runs");
  mkdirSync(join(runsRoot, "run-1"), { recursive: true });
  writeFileSync(join(runsRoot, "run-1", "profile-build-status.json"), `${JSON.stringify(profileBuildStatusFixture(), null, 2)}\n`, "utf8");
  writeFileSync(join(runsRoot, "run-1", "profile-build-model-calls.json"), `${JSON.stringify(profileBuildModelCallsFixture(), null, 2)}\n`, "utf8");
  const { report, reportDir } = assembleEvalReport({
    reportsRoot: join(tempRoot, "reports"),
    runsRoot,
    reportId: "202607030001-genshin-multisource-build",
    generatedAt: "2026-07-03T00:01:00.000Z",
    manifest,
    provider: "real",
    policyVersion: "persona-memory-v10-p0",
    promptVersion: "profile-extract-section-v1",
    runs: [runRecordFixture("run-1", "completed"), runRecordFixture("run-2", "failed")]
  });

  expect(report.metrics.buildCompletion).toEqual({ attempted: 2, completed: 1, completedNoDelta: 0, failed: 1 });
  expect(report.metrics.candidateQuality).toMatchObject({ runCount: 1, totalCount: 47, acceptedCount: 27, rejectedCount: 20 });
  expect(report.metrics.tokenUsage).toMatchObject({
    tracedRunCount: 1,
    traceCount: 1,
    inputTokens: 120,
    cachedInputTokens: 20,
    outputTokens: 30,
    reasoningTokens: 5,
    totalTokens: 150
  });
  expect(report.metrics.candidateQuality.sections).toContainEqual(
    expect.objectContaining({
      section: "relationship_memory",
      totalCount: 10,
      acceptedCount: 4,
      rejectedCount: 6,
      rejectionReasons: []
    })
  );
  expect(existsSync(join(reportDir, "eval-report.json"))).toBe(true);
  const summary = readFileSync(join(reportDir, "summary.md"), "utf8");
  expect(summary).toContain("run-1");
  expect(summary).toContain("failed");
  expect(summary).toContain("candidates 27/47 accepted");
});

test("workspace display names always respect the 15-character product limit", () => {
  expect(workspaceDisplayName("laoma", "genshin-multisource-laoma-202607031200-3").length).toBeLessThanOrEqual(15);
  expect(workspaceDisplayName("a-very-long-role-key", "ds-a-very-long-role-key-tag-12").length).toBeLessThanOrEqual(15);
  expect(workspaceDisplayName("laoma", "ds-laoma-t-1")).toBe("ev-laoma-1");
});

test("drift analyzer compares local PersonaDocument artifacts with the n-gram fallback scorer", async () => {
  const runsRoot = writeDriftRunsFixture();
  const drift = await analyzeProfileBuildDrift({
    runsRoot,
    scorer: createLocalNgramScorer(),
    runs: [runRecordFixture("run-1", "completed"), runRecordFixture("run-2", "completed")]
  });

  expect(drift.method).toBe(localNgramMethod);
  expect(drift.embeddingEndpointId).toBeUndefined();
  expect(drift.sections).toContainEqual(expect.objectContaining({ roleKey: "laoma", section: "role_profile", pairCount: 1 }));
  expect(drift.calibration).toBeUndefined();
});

test("drift analyzer tolerates both v11 flat and v12 append-only PersonaDocument shapes without throwing", async () => {
  const v11Root = writeShapeToleranceRunsFixture("runs-v11", v11ShapedPersonaDocument);
  const v12Root = writeShapeToleranceRunsFixture("runs-v12", v12ShapedPersonaDocument);
  const runs = [runRecordFixture("run-1", "completed"), runRecordFixture("run-2", "completed")];

  const v11Drift = await analyzeProfileBuildDrift({ runsRoot: v11Root, scorer: createLocalNgramScorer(), runs });
  const v12Drift = await analyzeProfileBuildDrift({ runsRoot: v12Root, scorer: createLocalNgramScorer(), runs });

  // Both document shapes must extract comparable blocks in the three re-shaped domains — v12 flat decision
  // records / file-style topic + relationship entries (with perceivedCounterpartView) and v11 three-bucket
  // decision + flat topic/relationship aggregates — so each domain section surfaces with a non-empty block
  // range instead of throwing on the unexpected shape.
  for (const drift of [v11Drift, v12Drift]) {
    for (const section of ["decision_action", "relationship_memory", "topic_memory"] as const) {
      const metrics = drift.sections.find((entry) => entry.roleKey === "laoma" && entry.section === section);
      expect(metrics?.blockCountRange[1]).toBeGreaterThan(0);
    }
  }
});

test("extraction-quality self-calibrates against the inlined E2 baseline (buildTotalLossRate/chatReadiness = 40%)", () => {
  const metrics = analyzeExtractionQuality(e2BaselineExtractionReportFixture());
  assertE2BaselineExtractionQuality(metrics);
  // Every named loss run and every chat-ready run must be attributable, not just counted.
  expect(metrics.buildTotalLossRate.runIds).toEqual([
    "genshin-multisource-laoma-e2baseline-1",
    "genshin-multisource-laoma-e2baseline-3",
    "genshin-multisource-nefer-e2baseline-2",
    "genshin-multisource-nefer-e2baseline-3"
  ]);
  expect(metrics.chatReadiness.runIds).toEqual([
    "genshin-multisource-laoma-e2baseline-2",
    "genshin-multisource-laoma-e2baseline-4",
    "genshin-multisource-laoma-e2baseline-5",
    "genshin-multisource-nefer-e2baseline-4"
  ]);
});

// Live re-calibration: when the real (gitignored) E2 report is present on disk, the analyzer must
// reproduce the exact same numbers over the real artifact, proving the inline fixture faithfully
// mirrors it. Skipped in fresh checkouts / CI where eval/ is absent.
test.skipIf(!existsSync(e2BaselineReportPath()))(
  "extraction-quality reproduces the E2 baseline numbers from the real eval-report.json on disk",
  () => {
    const report = evalReportSchema.parse(JSON.parse(readFileSync(e2BaselineReportPath(), "utf8")));
    assertE2BaselineExtractionQuality(analyzeExtractionQuality(report));
  }
);

test("extraction-quality recall gate fails a candidate below 95% of a baseline section and passes parity", () => {
  const baseline = analyzeExtractionQuality(e2BaselineExtractionReportFixture());
  // role_profile baseline = 25 → gate = 23.75; drop laoma-2 from 10 to 7 pulls the aggregate to 22.
  const belowGate = analyzeExtractionQuality(e2BaselineExtractionReportFixture({ laoma2RoleProfileAccepted: 7 }));
  const failing = evaluateRecallGate(baseline, belowGate);
  expect(failing.passed).toBe(false);
  const roleProfile = failing.sections.find((section) => section.section === "role_profile");
  expect(roleProfile).toMatchObject({ baselineAcceptedCount: 25, candidateAcceptedCount: 22, gateThreshold: 23.75, passed: false });

  const parity = evaluateRecallGate(baseline, baseline);
  expect(parity.passed).toBe(true);
  expect(parity.sections.every((section) => section.passed)).toBe(true);
});

test("extraction-quality markdown table surfaces the headline rates and the recall gate verdict", () => {
  const baseline = analyzeExtractionQuality(e2BaselineExtractionReportFixture());
  const candidate = analyzeExtractionQuality(e2BaselineExtractionReportFixture({ laoma2RoleProfileAccepted: 7 }));
  const table = renderExtractionQualityMarkdown({
    reportId: "202607031350-e2baseline-drift",
    metrics: baseline,
    label: "extraction-fixed-baseline",
    recallGate: { baselineReportId: "202607031350-e2baseline-drift", result: evaluateRecallGate(baseline, candidate) }
  });
  expect(table).toContain("buildTotalLossRate: 40.0% (4/10)");
  expect(table).toContain("chatReadiness: 40.0% (4/10)");
  expect(table).toContain("extraction-fixed-baseline");
  expect(table).toContain("total accepted observations: 107");
  expect(table).toContain("verdict: FAIL");
});

test("cosine similarity matches known vectors and rejects mismatched input", () => {
  expect(cosineSimilarity([1, 0], [1, 0])).toBeCloseTo(1, 8);
  expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0, 8);
  expect(cosineSimilarity([1, 2, 3], [2, 4, 6])).toBeCloseTo(1, 8);
  expect(cosineSimilarity([1, 0], [-1, 0])).toBeCloseTo(-1, 8);
  expect(() => cosineSimilarity([1, 0], [1])).toThrow(/equal length/u);
});

test("embedding client caches vectors on disk so reruns never re-call the endpoint", async () => {
  const cacheDir = join(tempRoot, "embed-cache");
  const { fetchImpl, calls } = fakeEmbeddingFetch();
  const config = { baseUrl: "https://example.invalid/embeddings", endpointId: "ep-test", apiKey: "key-test" };

  const first = new EmbeddingClient({ config, cacheDir, fetchImpl });
  const vectors = await first.embedBatch(["Keeps concise plans.", "Keeps concise planning.", "Keeps concise plans."]);
  expect(calls.length).toBe(2);
  expect(vectors.get("Keeps concise plans.")).toEqual(fakeVector("Keeps concise plans."));

  const second = new EmbeddingClient({ config, cacheDir, fetchImpl });
  const cached = await second.embedBatch(["Keeps concise plans.", "Keeps concise planning."]);
  expect(calls.length).toBe(2);
  expect(cached.get("Keeps concise planning.")).toEqual(fakeVector("Keeps concise planning."));
  expect(second.vectorFor("Keeps concise plans.")).toEqual(fakeVector("Keeps concise plans."));
});

test("resolveEmbeddingEnv refuses partial configuration instead of falling back silently", () => {
  const stash = new Map<string, string | undefined>();
  for (const key of ["EMBEDDING_BASE_URL", "EMBEDDING_ENDPOINT_ID", "EMBEDDING_API_KEY"]) {
    stash.set(key, process.env[key]);
    delete process.env[key];
  }
  try {
    expect(resolveEmbeddingEnv(tempRoot)).toBeUndefined();
    writeFileSync(join(tempRoot, ".env.local"), "EMBEDDING_BASE_URL=https://example.invalid\nEMBEDDING_ENDPOINT_ID=ep-test\n", "utf8");
    expect(resolveEmbeddingEnv(tempRoot)).toBeUndefined();
    writeFileSync(
      join(tempRoot, ".env.local"),
      "EMBEDDING_BASE_URL=https://example.invalid\nEMBEDDING_ENDPOINT_ID=ep-test\nEMBEDDING_API_KEY=key-test\n",
      "utf8"
    );
    expect(resolveEmbeddingEnv(tempRoot)).toEqual({ baseUrl: "https://example.invalid", endpointId: "ep-test", apiKey: "key-test" });
  } finally {
    for (const [key, value] of stash) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  }
});

test("drift analyzer uses embedding cosine as the primary content judgment", async () => {
  const runsRoot = writeDriftRunsFixture();
  const { fetchImpl } = fakeEmbeddingFetch();
  const client = new EmbeddingClient({
    config: { baseUrl: "https://example.invalid/embeddings", endpointId: "ep-test", apiKey: "key-test" },
    cacheDir: join(tempRoot, "embed-cache"),
    fetchImpl
  });
  const drift = await analyzeProfileBuildDrift({
    runsRoot,
    scorer: createEmbeddingScorer(client),
    runs: [runRecordFixture("run-1", "completed"), runRecordFixture("run-2", "completed")]
  });

  expect(drift.method).toBe(embeddingCosineMethod);
  expect(drift.embeddingEndpointId).toBe("ep-test");
  expect(drift.contentSimilarityThreshold).toBe(0.85);
  const roleProfile = drift.sections.find((section) => section.section === "role_profile");
  // fakeVector gives the two statements cosine 0.9: above the 0.5 alignment floor and the 0.85 content threshold.
  expect(roleProfile?.structure.rate).toBe(0);
  expect(roleProfile?.content.rate).toBe(0);
});

test("calibration pack samples stratified pairs, hides similarity, and scores human labels", () => {
  const pairs: DriftAlignedPair[] = [
    alignedPair("laoma", "role_profile", "角冠让她行动不便。", "她的角冠很碍事。", 0.9),
    alignedPair("laoma", "role_profile", "重视同伴安全。", "优先保护队友。", 0.8),
    alignedPair("laoma", "dialogue_style", "语气平静。", "喜欢用比喻。", 0.4),
    alignedPair("laoma", "dialogue_style", "常用敬语。", "偶尔自嘲。", 0.3),
    alignedPair("laoma", "topic_memory", "关注月光变化。", "记挂月光的事。", 0.88),
    alignedPair("nefer", "role_profile", "自称考古学家。", "说自己研究遗迹。", 0.7),
    alignedPair("nefer", "role_profile", "害怕黑暗。", "喜欢甜食。", 0.35),
    alignedPair("nefer", "decision_action", "先侦察再行动。", "行动前必先观察。", 0.86),
    alignedPair("nefer", "decision_action", "避免正面冲突。", "遇险先撤退。", 0.55),
    alignedPair("nefer", "topic_memory", "聊过沙漠气候。", "谈论过沙漠温差。", 0.75),
    alignedPair("nefer", "topic_memory", "提到过古代文字。", "念叨古文字破译。", 0.72),
    alignedPair("laoma", "topic_memory", "常谈狩猎技巧。", "闲聊烹饪心得。", 0.42)
  ];
  const records = sampleCalibrationPairs(pairs, 10);
  expect(records.length).toBeGreaterThanOrEqual(10);
  expect(new Set(records.map((record) => record.roleKey))).toEqual(new Set(["laoma", "nefer"]));
  expect(new Set(records.map((record) => record.section)).size).toBeGreaterThanOrEqual(3);

  const pack = renderCalibrationPackMarkdown(records, "2026-07-03T10:00:00.000Z");
  expect(pack).toContain("pair-01");
  expect(pack).not.toContain("similarity");
  expect(pack).not.toContain("0.9");

  const annotated = pack.replace(/^- manual:$/gmu, "- manual: same").replace(/^- reason:$/gmu, "- reason: 同一声明的改写");
  const annotations = parsePackAnnotations(annotated);
  expect(annotations.size).toBe(records.length);
  expect(annotations.get("pair-01")?.manual).toBe("same");
  expect(() => parsePackAnnotations(pack)).toThrow(/manually labeled/u);

  const chineseAnnotated = pack
    .replace(/^- manual:$/mu, "- manual:是")
    .replace(/^- manual:$/gmu, "- manual:否")
    .replace(/^- reason:$/gmu, "- reason:同义句");
  const chineseAnnotations = parsePackAnnotations(chineseAnnotated);
  expect(chineseAnnotations.get("pair-01")?.manual).toBe("same");
  expect(chineseAnnotations.get("pair-02")?.manual).toBe("different");
});

test("calibration scoring searches a threshold that clears the 80% agreement gate", () => {
  const records = sampleCalibrationPairs(
    [
      alignedPair("laoma", "role_profile", "a1", "b1", 0.9),
      alignedPair("laoma", "dialogue_style", "a2", "b2", 0.8),
      alignedPair("laoma", "decision_action", "a3", "b3", 0.78),
      alignedPair("nefer", "role_profile", "a4", "b4", 0.76),
      alignedPair("nefer", "dialogue_style", "a5", "b5", 0.74),
      alignedPair("nefer", "decision_action", "a6", "b6", 0.72),
      alignedPair("laoma", "topic_memory", "a7", "b7", 0.4),
      alignedPair("nefer", "topic_memory", "a8", "b8", 0.38),
      alignedPair("laoma", "relationship_memory", "a9", "b9", 0.36),
      alignedPair("nefer", "relationship_memory", "a10", "b10", 0.34)
    ],
    10
  );
  const annotations = new Map(
    records.map((record) => [record.pairId, { manual: record.similarity >= 0.7 ? ("same" as const) : ("different" as const), reason: "test" }])
  );

  const best = searchBestThreshold(records, annotations, 0.85);
  expect(best.agreementRate).toBe(1);
  expect(best.threshold).toBeLessThan(0.72);
  expect(best.threshold).toBeGreaterThan(0.4);

  const result = buildCalibrationResult({
    records,
    annotations,
    method: embeddingCosineMethod,
    embeddingEndpointId: "ep-test",
    initialThreshold: 0.85,
    finalThreshold: best.threshold,
    annotator: "tester",
    annotatedAt: "2026-07-03T11:00:00.000Z"
  });
  expect(result.agreementRate).toBe(1);
  expect(result.sampleCount).toBe(records.length);
  expect(result.irreconcilable).toBeUndefined();
  expect(result.items.every((item) => item.automatic === item.manual)).toBe(true);
});

// Per-run, per-section accepted-observation counts recomputed directly from the E2 history report
// eval/reports/202607031350-e2baseline-drift/eval-report.json (metrics.candidateQuality.runs[]).
// eval/ is gitignored, so these numbers are inlined here as the portable self-calibration fixture;
// the live test above re-verifies them against the on-disk report whenever it is present.
// Section order: [role_profile, dialogue_style, decision_action, relationship_memory, topic_memory].
const e2BaselineRunRows: Array<{ roleKey: string; seq: number; totalCount: number; accepted: [number, number, number, number, number] }> = [
  { roleKey: "laoma", seq: 1, totalCount: 0, accepted: [0, 0, 0, 0, 0] },
  { roleKey: "laoma", seq: 2, totalCount: 47, accepted: [10, 4, 9, 5, 5] },
  { roleKey: "laoma", seq: 3, totalCount: 0, accepted: [0, 0, 0, 0, 0] },
  { roleKey: "laoma", seq: 4, totalCount: 26, accepted: [3, 3, 5, 5, 4] },
  { roleKey: "laoma", seq: 5, totalCount: 35, accepted: [7, 4, 5, 8, 4] },
  { roleKey: "nefer", seq: 1, totalCount: 21, accepted: [0, 0, 0, 0, 1] },
  { roleKey: "nefer", seq: 2, totalCount: 0, accepted: [0, 0, 0, 0, 0] },
  { roleKey: "nefer", seq: 3, totalCount: 0, accepted: [0, 0, 0, 0, 0] },
  { roleKey: "nefer", seq: 4, totalCount: 24, accepted: [5, 2, 2, 5, 3] },
  { roleKey: "nefer", seq: 5, totalCount: 21, accepted: [0, 0, 1, 2, 5] }
];

const e2BaselineSectionOrder = ["role_profile", "dialogue_style", "decision_action", "relationship_memory", "topic_memory"] as const;

// Builds the minimal report view the extraction-quality evaluator consumes from the E2 baseline rows,
// with an optional override used by the recall-gate test to sink one section below the 95% floor.
function e2BaselineExtractionReportFixture(override?: { laoma2RoleProfileAccepted: number }): ExtractionQualityReport {
  const rows = e2BaselineRunRows.map((row) => {
    const accepted = [...row.accepted] as [number, number, number, number, number];
    if (override !== undefined && row.roleKey === "laoma" && row.seq === 2) {
      accepted[0] = override.laoma2RoleProfileAccepted;
    }
    return { ...row, accepted };
  });
  const candidateRuns = rows.map((row) => ({
    runId: `genshin-multisource-${row.roleKey}-e2baseline-${row.seq}`,
    roleKey: row.roleKey,
    totalCount: row.totalCount,
    sections: e2BaselineSectionOrder.map((section, index) => ({ section, acceptedCount: row.accepted[index] ?? 0 }))
  }));
  return {
    runs: candidateRuns.map((run) => ({ runId: run.runId, roleKey: run.roleKey })),
    metrics: {
      buildCompletion: { attempted: candidateRuns.length },
      candidateQuality: { runs: candidateRuns }
    }
  };
}

// Shared self-calibration assertions: the exact recomputed E2 baseline numbers (p3 roadmap §4).
function assertE2BaselineExtractionQuality(metrics: ExtractionQualityMetrics): void {
  expect(metrics.attempted).toBe(10);
  expect(metrics.buildTotalLossRate).toMatchObject({ numerator: 4, denominator: 10, rate: 0.4 });
  expect(metrics.chatReadiness).toMatchObject({ numerator: 4, denominator: 10, rate: 0.4 });

  const coverage = new Map(metrics.sectionCoverage.map((entry) => [entry.section, entry.coverage.rate]));
  expect(coverage.get("role_profile")).toBe(0.4);
  expect(coverage.get("dialogue_style")).toBe(0.4);
  expect(coverage.get("decision_action")).toBe(0.5);
  expect(coverage.get("relationship_memory")).toBe(0.5);
  expect(coverage.get("topic_memory")).toBe(0.6);

  const accepted = new Map(metrics.perSectionAcceptedCount.sections.map((entry) => [entry.section, entry.acceptedCount]));
  expect(accepted.get("role_profile")).toBe(25);
  expect(accepted.get("dialogue_style")).toBe(13);
  expect(accepted.get("decision_action")).toBe(22);
  expect(accepted.get("relationship_memory")).toBe(25);
  expect(accepted.get("topic_memory")).toBe(22);
  expect(metrics.perSectionAcceptedCount.totalAcceptedCount).toBe(107);
}

// Resolves the on-disk path of the real E2 baseline report by walking up to the pnpm workspace root.
function e2BaselineReportPath(): string {
  let current = dirname(fileURLToPath(import.meta.url));
  for (let depth = 0; depth < 10; depth += 1) {
    if (existsSync(join(current, "pnpm-workspace.yaml"))) {
      return join(current, "eval", "reports", "202607031350-e2baseline-drift", "eval-report.json");
    }
    current = dirname(current);
  }
  return join("eval", "reports", "202607031350-e2baseline-drift", "eval-report.json");
}

// Returns the narrow Profile Build status fixture that mirrors the fixcheck 27/47 distribution without
// including candidate text, evidence pointers, provider payloads, or a legacy Trace envelope.
function profileBuildStatusFixture(): Record<string, unknown> {
  return {
    run: {
      id: "profile_build_run_1",
      workspaceId: "workspace_1",
      sourceDocumentIds: ["source_1"],
      targetRoleIds: ["role_1"],
      contextRoleIds: [],
      otherRoleIds: [],
      status: "completed",
      policyVersion: "policy.v1",
      promptVersion: "v1",
      resultSummary: {},
      warnings: [],
      createdAt: "2026-07-12T10:00:00.000Z",
      updatedAt: "2026-07-12T10:00:01.000Z"
    },
    stepViews: [],
    domainProgress: [
      { section: "decision_action", label: "Decision", status: "recorded", candidateCount: 9, verifiedCount: 3, rejectedCount: 6 },
      { section: "dialogue_style", label: "Dialogue", status: "recorded", candidateCount: 5, verifiedCount: 5, rejectedCount: 0 },
      { section: "relationship_memory", label: "Relationship", status: "recorded", candidateCount: 10, verifiedCount: 4, rejectedCount: 6 },
      { section: "role_profile", label: "Role", status: "recorded", candidateCount: 16, verifiedCount: 9, rejectedCount: 7 },
      { section: "topic_memory", label: "Topic", status: "recorded", candidateCount: 7, verifiedCount: 6, rejectedCount: 1 }
    ]
  };
}

// The model-call artifact is sourced from canonical metadata only: origin and token usage, never body.
function profileBuildModelCallsFixture(): Record<string, unknown>[] {
  return [{
    modelCallId: "wmc_eval_1",
    origin: { profileBuildRunId: "profile_build_run_1" },
    tokenUsage: { inputTokens: 120, cachedInputTokens: 20, outputTokens: 30, reasoningTokens: 5, totalTokens: 150 }
  }];
}

// Writes two run directories whose PersonaDocuments differ by one paraphrased role_profile fact.
function writeDriftRunsFixture(): string {
  const runsRoot = join(tempRoot, "runs");
  for (const runId of ["run-1", "run-2"]) {
    mkdirSync(join(runsRoot, runId), { recursive: true });
  }
  writeFileSync(join(runsRoot, "run-1", "persona-document-preview.json"), `${JSON.stringify(personaPreviewFixture("Keeps concise plans."), null, 2)}\n`, "utf8");
  writeFileSync(join(runsRoot, "run-2", "persona-document-preview.json"), `${JSON.stringify(personaPreviewFixture("Keeps concise planning."), null, 2)}\n`, "utf8");
  return runsRoot;
}

// Deterministic per-text fake embedding: the two drift fixture statements land at cosine 0.9.
function fakeVector(text: string): number[] {
  if (text === "Keeps concise plans.") {
    return [1, 0];
  }
  if (text === "Keeps concise planning.") {
    return [0.9, 0.4358898943540674];
  }

  return [0, 1];
}

// Fake external embedding endpoint (true system boundary) that records every remote call.
function fakeEmbeddingFetch(): { fetchImpl: typeof fetch; calls: string[] } {
  const calls: string[] = [];
  const fetchImpl = (async (_url: unknown, init?: { body?: unknown }) => {
    const body = JSON.parse(String(init?.body ?? "{}")) as { input?: Array<{ text?: string }> };
    const text = body.input?.[0]?.text ?? "";
    calls.push(text);
    return {
      ok: true,
      status: 200,
      json: async () => ({ data: { embedding: fakeVector(text) } })
    };
  }) as unknown as typeof fetch;
  return { fetchImpl, calls };
}

// Builds one aligned drift pair for calibration sampling tests.
function alignedPair(roleKey: string, section: string, leftText: string, rightText: string, similarity: number): DriftAlignedPair {
  return {
    roleKey,
    section: section as DriftAlignedPair["section"],
    leftRunId: "run-1",
    rightRunId: "run-2",
    leftText,
    rightText,
    similarity
  };
}

// Writes two identical-shape run directories from a plain-JSON PersonaDocument builder, used by the
// dual-shape tolerance test to feed the analyzer v11 and v12 documents through the real load path.
function writeShapeToleranceRunsFixture(subdir: string, documentFixture: () => Record<string, unknown>): string {
  const runsRoot = join(tempRoot, subdir);
  for (const runId of ["run-1", "run-2"]) {
    mkdirSync(join(runsRoot, runId), { recursive: true });
    writeFileSync(join(runsRoot, runId, "persona-document-preview.json"), `${JSON.stringify(documentFixture(), null, 2)}\n`, "utf8");
  }
  return runsRoot;
}

// v11 history-artifact PersonaDocument: three-bucket decision patterns, flat aggregate topic/relationship
// memories (no append-only entries[]). Plain JSON — the analyzer must duck-type it, never zod-parse it.
function v11ShapedPersonaDocument(): Record<string, unknown> {
  return {
    personaDocument: {
      workspaceId: "workspace_1",
      targetRoleId: "role_1",
      personaCommitId: "commit_v11",
      roleProfile: { summary: "Role.", identityFacts: [{ factId: "fact_1", statement: "老马守护同伴。" }], valuesAndMotivations: [], preferencesAndBoundaries: [] },
      dialogueStyleProfile: { summary: "Dialogue.", tonePatterns: [{ patternId: "tone_1", summary: "语气平静。" }], expressionPatterns: [], repairAndBoundaryPatterns: [] },
      decisionActionProfile: {
        summary: "Decision.",
        goalPatterns: [{ patternId: "goal_1", summary: "先侦察再行动。" }],
        tradeoffPatterns: [{ patternId: "tradeoff_1", summary: "牺牲速度换安全。" }],
        riskAndEvidencePatterns: [{ patternId: "risk_1", summary: "记录不确定处。" }]
      },
      relationshipMemories: [
        {
          counterpartRoleId: "role_2",
          summary: "旧聚合关系。",
          knownFactsAboutCounterpart: [{ factId: "rel_fact_1", statement: "同伴提供情报。" }],
          interactionPatterns: [{ patternId: "rel_pattern_1", summary: "常与其确认约束。" }],
          relationshipBoundaries: []
        }
      ],
      topicMemories: [
        {
          topicKey: "planning",
          normalizedTopic: "planning",
          summary: "旧聚合话题。",
          stanceOrPreference: [{ patternId: "topic_stance_1", summary: "偏好有序步骤。" }],
          ongoingThreads: [{ patternId: "topic_thread_1", summary: "跟踪实现阶段。" }]
        }
      ]
    }
  };
}

// v12 (ADR-019) PersonaDocument: flat append-only decision records + file-style topic/relationship
// entries, the relationship entry carrying a perceivedCounterpartView item. Plain JSON, not zod-parsed.
function v12ShapedPersonaDocument(): Record<string, unknown> {
  return {
    personaDocument: {
      workspaceId: "workspace_1",
      targetRoleId: "role_1",
      personaCommitId: "commit_v12",
      roleProfile: { summary: "Role.", identityFacts: [{ factId: "fact_1", statement: "老马守护同伴。" }], valuesAndMotivations: [], preferencesAndBoundaries: [] },
      dialogueStyleProfile: { summary: "Dialogue.", tonePatterns: [{ patternId: "tone_1", summary: "语气平静。" }], expressionPatterns: [], repairAndBoundaryPatterns: [] },
      decisionActionProfile: {
        currentSummary: "Decision.",
        records: [{ entryId: "decision_record_1", importOrdinal: 1, sourceDocumentIds: ["sd_1"], subject: "侦察", summary: "先侦察再行动。", content: "在行动前先派人侦察周边环境。" }]
      },
      relationshipMemories: [
        {
          counterpartRoleId: "role_2",
          currentSummary: "文件式关系。",
          entries: [
            {
              entryId: "rel_entry_1",
              importOrdinal: 1,
              sourceDocumentIds: ["sd_1"],
              summary: "首层关系。",
              knownFactsAboutCounterpart: [{ factId: "rel_fact_1", statement: "同伴提供情报。" }],
              interactionPatterns: [{ patternId: "rel_pattern_1", summary: "常与其确认约束。" }],
              relationshipBoundaries: [],
              perceivedCounterpartView: [{ viewId: "view_1", statement: "同伴视其为领队。", evidenceRefs: [{ messageId: "m1", quote: "同伴的原话。" }] }]
            }
          ]
        }
      ],
      topicMemories: [
        {
          topicKey: "planning",
          normalizedTopic: "planning",
          currentSummary: "文件式话题。",
          entries: [
            {
              entryId: "topic_entry_1",
              importOrdinal: 1,
              sourceDocumentIds: ["sd_1"],
              summary: "首层话题。",
              stanceOrPreference: [{ patternId: "topic_stance_1", summary: "偏好有序步骤。" }],
              ongoingThreads: [{ patternId: "topic_thread_1", summary: "跟踪实现阶段。" }]
            }
          ]
        }
      ]
    }
  };
}

// Returns a minimal Profile Preview artifact containing one role_profile fact.
function personaPreviewFixture(statement: string): Record<string, unknown> {
  return {
    personaDocument: {
      workspaceId: "workspace_1",
      targetRoleId: "role_1",
      personaCommitId: "commit_1",
      roleProfile: {
        summary: "One fact.",
        identityFacts: [{ factId: "fact_1", statement }],
        valuesAndMotivations: [],
        preferencesAndBoundaries: []
      },
      dialogueStyleProfile: {
        summary: "No verified dialogue style observations yet.",
        tonePatterns: [],
        expressionPatterns: [],
        repairAndBoundaryPatterns: []
      },
      decisionActionProfile: {
        currentSummary: "No verified decision and action observations yet.",
        records: []
      },
      relationshipMemories: [],
      topicMemories: []
    }
  };
}
