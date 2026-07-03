// Dataset manifest generation, loading, and checksum verification for the locked data/ dataset root.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync, writeFileSync, existsSync } from "node:fs";
import { join, relative, sep } from "node:path";
import {
  evalDatasetManifestSchema,
  type EvalDatasetFile,
  type EvalDatasetManifest
} from "@persona-memory/contracts/eval";

export const manifestFileName = "dataset.manifest.json";
export const sourcesDirName = "sources";

// Computes the lowercase hex sha256 of one buffer.
export function sha256Hex(content: Buffer | string): string {
  return createHash("sha256").update(content).digest("hex");
}

// Scans <datasetRoot>/sources for *.txt files and returns sorted file entries with hashes.
export function scanDatasetSourceFiles(datasetRoot: string): EvalDatasetFile[] {
  const sourcesDir = join(datasetRoot, sourcesDirName);
  const entries = readdirSync(sourcesDir)
    .filter((name) => name.endsWith(".txt"))
    .sort();
  if (entries.length === 0) {
    throw new Error(`No .txt source files found under ${sourcesDir}`);
  }

  return entries.map((name) => {
    const filePath = join(sourcesDir, name);
    const content = readFileSync(filePath);
    return {
      path: relative(datasetRoot, filePath).split(sep).join("/"),
      sha256: sha256Hex(content),
      bytes: statSync(filePath).size
    };
  });
}

// Derives the dataset-level checksum from the sorted per-file hashes so any byte change invalidates it.
export function datasetChecksum(files: readonly EvalDatasetFile[]): string {
  const digestInput = files.map((file) => `${file.path}:${file.sha256}`).join("\n");
  return sha256Hex(digestInput);
}

export interface GenerateManifestInput {
  datasetRoot: string;
  datasetId: string;
  generatedAt: string;
}

// Generates or refreshes the manifest: file hashes are always rescanned; hand-edited
// roles/groundTruth/license sections of an existing manifest are preserved.
export function generateDatasetManifest(input: GenerateManifestInput): EvalDatasetManifest {
  const files = scanDatasetSourceFiles(input.datasetRoot);
  const existing = loadExistingManifest(input.datasetRoot);

  const manifest: EvalDatasetManifest = {
    datasetId: existing?.datasetId ?? input.datasetId,
    version: existing?.version ?? "1.0.0",
    sourceFormat: existing?.sourceFormat ?? "feishu_text",
    generatedAt: input.generatedAt,
    checksum: datasetChecksum(files),
    files,
    roles: existing?.roles ?? [],
    unmatchedSpeakerPolicy: existing?.unmatchedSpeakerPolicy ?? "context",
    groundTruth: existing?.groundTruth ?? { personaCards: false, replyStatusQuestions: false },
    license: existing?.license ?? "synthetic-public-ip",
    ...(existing?.notes === undefined ? {} : { notes: existing.notes })
  };

  const parsed = evalDatasetManifestSchema.parse(manifest);
  writeFileSync(join(input.datasetRoot, manifestFileName), `${JSON.stringify(parsed, null, 2)}\n`, "utf8");
  return parsed;
}

// Loads and schema-validates the manifest from a dataset root.
export function loadDatasetManifest(datasetRoot: string): EvalDatasetManifest {
  const manifestPath = join(datasetRoot, manifestFileName);
  return evalDatasetManifestSchema.parse(JSON.parse(readFileSync(manifestPath, "utf8")));
}

// Re-hashes every manifest file and throws when any byte or the dataset checksum drifted.
export function verifyDatasetChecksum(datasetRoot: string, manifest: EvalDatasetManifest): void {
  for (const file of manifest.files) {
    const actual = sha256Hex(readFileSync(join(datasetRoot, file.path)));
    if (actual !== file.sha256) {
      throw new Error(`Dataset file checksum mismatch for ${file.path}; regenerate ${manifestFileName} before running.`);
    }
  }
  const actualDatasetChecksum = datasetChecksum(manifest.files);
  if (actualDatasetChecksum !== manifest.checksum) {
    throw new Error(`Dataset checksum mismatch; regenerate ${manifestFileName} before running.`);
  }
}

// Reads an existing manifest leniently so regeneration survives partially valid files.
function loadExistingManifest(datasetRoot: string): EvalDatasetManifest | undefined {
  const manifestPath = join(datasetRoot, manifestFileName);
  if (!existsSync(manifestPath)) {
    return undefined;
  }
  const result = evalDatasetManifestSchema.safeParse(JSON.parse(readFileSync(manifestPath, "utf8")));
  return result.success ? result.data : undefined;
}
