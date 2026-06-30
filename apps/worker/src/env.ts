// Repository-local environment loading helpers for worker runtime commands.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export interface LoadEnvLocalOptions {
  cwd?: string;
  env?: Record<string, string | undefined>;
}

// Loads the nearest repo-local .env.local file without overriding existing environment values.
export function loadEnvLocal(options: LoadEnvLocalOptions = {}): void {
  const env = options.env ?? process.env;
  const envPath = findEnvLocalPath(options.cwd ?? process.cwd());

  if (envPath === undefined) {
    return;
  }

  for (const rawLine of readFileSync(envPath, "utf8").split(/\r?\n/u)) {
    const parsedLine = parseEnvLine(rawLine);
    if (parsedLine === undefined) {
      continue;
    }

    const [key, value] = parsedLine;
    if (env[key] === undefined) {
      env[key] = value;
    }
  }
}

// Finds .env.local from either repo root or the worker package directory.
function findEnvLocalPath(cwd: string): string | undefined {
  const candidates = [join(cwd, ".env.local"), join(cwd, "../../.env.local")];

  return candidates.find((candidate) => existsSync(candidate));
}

// Parses one dotenv line while ignoring comments, blanks, and invalid keys.
function parseEnvLine(rawLine: string): [string, string] | undefined {
  const line = rawLine.trim();
  if (line.length === 0 || line.startsWith("#")) {
    return undefined;
  }

  const equalsIndex = line.indexOf("=");
  if (equalsIndex <= 0) {
    return undefined;
  }

  const key = line.slice(0, equalsIndex).trim();
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/u.test(key)) {
    return undefined;
  }

  return [key, stripEnvValueQuotes(line.slice(equalsIndex + 1).trim())];
}

// Removes matching single or double quotes from one environment value.
function stripEnvValueQuotes(value: string): string {
  const first = value.at(0);
  const last = value.at(-1);

  if ((first === "\"" && last === "\"") || (first === "'" && last === "'")) {
    return value.slice(1, -1);
  }

  return value;
}
