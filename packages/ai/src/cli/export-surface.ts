// Debug CLI that exports paste-ready provider request bodies for registered surfaces and configs.
import { readFile, writeFile } from "node:fs/promises";
import { surfaceIds, type SurfaceId } from "../types";
import { promptOverridesEnvKey } from "../active-versions";
import { buildDeepAgentConfigPreview, buildProviderRequestPreview } from "../preview";

interface ExportSurfaceCliArgs {
  surfaceId?: SurfaceId;
  configId?: string;
  overrides?: string;
  inputPath?: string;
  outPath?: string;
}

// Runs the export CLI: parse args, assemble the preview, and print or write it.
async function main(argv: readonly string[]): Promise<void> {
  const args = parseCliArgs(argv);
  if (args.surfaceId === undefined && args.configId === undefined) {
    printUsage();
    process.exitCode = 1;
    return;
  }

  const env: Record<string, string | undefined> = {
    ...(args.overrides === undefined ? {} : { [promptOverridesEnvKey]: args.overrides }),
    ...(args.overrides === undefined && typeof process.env[promptOverridesEnvKey] === "string"
      ? { [promptOverridesEnvKey]: process.env[promptOverridesEnvKey] }
      : {})
  };
  const preview =
    args.surfaceId !== undefined
      ? buildProviderRequestPreview({
          surfaceId: args.surfaceId,
          ...(args.inputPath === undefined ? {} : { sampleInput: await readSampleInput(args.inputPath) }),
          env
        })
      : buildDeepAgentConfigPreview(args.configId ?? "", env);
  const serialized = JSON.stringify(preview, null, 2);

  if (args.outPath === undefined) {
    console.log(serialized);
    return;
  }
  await writeFile(args.outPath, `${serialized}\n`, "utf8");
  console.log(`Preview written to ${args.outPath}`);
}

// Parses supported --surface/--config/--override/--input/--out CLI flags.
function parseCliArgs(argv: readonly string[]): ExportSurfaceCliArgs {
  const args: ExportSurfaceCliArgs = {};
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    const value = argv[index + 1];
    if (flag === "--surface" && value !== undefined) {
      if (!(surfaceIds as readonly string[]).includes(value)) {
        throw new Error(`Unknown surface id '${value}'. Registered ids: ${surfaceIds.join(", ")}`);
      }
      args.surfaceId = value as SurfaceId;
      index += 1;
    } else if (flag === "--config" && value !== undefined) {
      args.configId = value;
      index += 1;
    } else if (flag === "--override" && value !== undefined) {
      args.overrides = args.overrides === undefined ? value : `${args.overrides},${value}`;
      index += 1;
    } else if (flag === "--input" && value !== undefined) {
      args.inputPath = value;
      index += 1;
    } else if (flag === "--out" && value !== undefined) {
      args.outPath = value;
      index += 1;
    }
  }

  return args;
}

// Reads and parses a sample provider input JSON file.
async function readSampleInput(inputPath: string): Promise<Record<string, unknown>> {
  const parsed = JSON.parse(await readFile(inputPath, "utf8")) as unknown;
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("Sample input file must contain one JSON object.");
  }

  return parsed as Record<string, unknown>;
}

// Prints CLI usage for missing arguments.
function printUsage(): void {
  console.log(
    [
      "Usage:",
      "  surface:export -- --surface <surfaceId> [--override surfaceId=promptTemplateId] [--input sample.json] [--out preview.json]",
      "  surface:export -- --config <deepAgentConfigId> [--override surfaceId=promptTemplateId] [--out preview.json]"
    ].join("\n")
  );
}

await main(process.argv.slice(2));
