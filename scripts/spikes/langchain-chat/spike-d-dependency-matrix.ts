import { execFile } from "node:child_process";
import { promisify } from "node:util";

import { redactedJson } from "./common";

const execFileAsync = promisify(execFile);

const packages = [
  "langchain",
  "@langchain/core",
  "@langchain/langgraph",
  "@langchain/openai",
  "deepagents",
  "zod"
] as const;

type PackageMatrixEntry = {
  packageName: string;
  version: string;
  peerDependencies: Record<string, unknown> | null;
  dependencies: Record<string, unknown> | null;
  unpackedSize: number | null;
  engines: Record<string, unknown> | null;
  packageScripts: string[];
  hasPostinstallScript: boolean;
};

async function npmView(packageName: string): Promise<PackageMatrixEntry> {
  const { stdout } = await execFileAsync("npm", [
    "view",
    packageName,
    "version",
    "peerDependencies",
    "dependencies",
    "dist.unpackedSize",
    "engines",
    "scripts",
    "--json"
  ]);
  const parsed = JSON.parse(stdout) as {
    version?: string;
    peerDependencies?: Record<string, unknown>;
    dependencies?: Record<string, unknown>;
    "dist.unpackedSize"?: number;
    dist?: { unpackedSize?: number };
    engines?: Record<string, unknown>;
    scripts?: Record<string, string>;
  };
  const scripts = parsed.scripts ?? {};
  return {
    packageName,
    version: parsed.version ?? "unknown",
    peerDependencies: parsed.peerDependencies ?? null,
    dependencies: parsed.dependencies ?? null,
    unpackedSize: parsed["dist.unpackedSize"] ?? parsed.dist?.unpackedSize ?? null,
    engines: parsed.engines ?? null,
    packageScripts: Object.keys(scripts).sort(),
    hasPostinstallScript: Object.keys(scripts).some((name) => name === "postinstall" || name === "preinstall" || name === "install")
  };
}

async function pnpmWhyZod(): Promise<string> {
  const { stdout } = await execFileAsync("npx", ["-y", "pnpm@9.15.4", "ls", "zod", "--depth=10"], {
    maxBuffer: 1024 * 1024 * 10
  });
  return stdout.trim();
}

async function main(): Promise<void> {
  const matrix = [];
  for (const packageName of packages) {
    matrix.push(await npmView(packageName));
  }

  console.log(redactedJson({
    spike: "D",
    node: process.version,
    packageManager: "pnpm@9.15.4",
    packageMatrix: matrix,
    zodTree: await pnpmWhyZod()
  }));
}

await main();
