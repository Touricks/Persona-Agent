// Environment resolution for the shared embedding runtime (ADR-018 Addendum): EMBEDDING_* selects
// the Ark embedding endpoint used by BOTH the product runtime (Persona Chat RAG) and the
// eval-harness; QDRANT_URL locates the docker qdrant service; PERSONA_CHAT_RAG gates the chat RAG
// read branch (default off — off keeps the E3 degraded branches byte-identical). Values resolve
// from process.env first, then repo-root .env.local, mirroring the eval-harness precedence.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export interface EmbeddingEnvConfig {
  baseUrl: string;
  endpointId: string;
  apiKey: string;
}

export interface PersonaRagEnvConfig {
  embedding: EmbeddingEnvConfig;
  qdrantUrl: string;
}

// Reads EMBEDDING_* config from the environment with .env.local fallback; undefined when any of
// the three variables is missing (callers decide between degrade and hard-fail).
export function resolveEmbeddingEnv(repoRoot: string, env: NodeJS.ProcessEnv = process.env): EmbeddingEnvConfig | undefined {
  const read = envReader(repoRoot, env);
  const baseUrl = read("EMBEDDING_BASE_URL");
  const endpointId = read("EMBEDDING_ENDPOINT_ID");
  const apiKey = read("EMBEDDING_API_KEY");
  if (baseUrl === undefined || endpointId === undefined || apiKey === undefined) {
    return undefined;
  }

  return { baseUrl, endpointId, apiKey };
}

// Reads the qdrant service URL; undefined when unset (RAG then degrades, never mocks).
export function resolveQdrantUrl(repoRoot: string, env: NodeJS.ProcessEnv = process.env): string | undefined {
  return envReader(repoRoot, env)("QDRANT_URL");
}

// True only when PERSONA_CHAT_RAG resolves to the literal "on" (default off, ADR-018).
export function isPersonaChatRagEnabled(repoRoot: string, env: NodeJS.ProcessEnv = process.env): boolean {
  return envReader(repoRoot, env)("PERSONA_CHAT_RAG") === "on";
}

// Resolves the full RAG runtime config; undefined when embedding or qdrant config is missing.
export function resolvePersonaRagEnv(repoRoot: string, env: NodeJS.ProcessEnv = process.env): PersonaRagEnvConfig | undefined {
  const embedding = resolveEmbeddingEnv(repoRoot, env);
  const qdrantUrl = resolveQdrantUrl(repoRoot, env);
  if (embedding === undefined || qdrantUrl === undefined) {
    return undefined;
  }

  return { embedding, qdrantUrl };
}

// Builds a reader that prefers live environment variables over .env.local file values.
function envReader(repoRoot: string, env: NodeJS.ProcessEnv): (key: string) => string | undefined {
  const fileEnv = parseEnvLocal(join(repoRoot, ".env.local"));

  return (key: string): string | undefined => {
    const value = env[key] ?? fileEnv[key];
    return value !== undefined && value.length > 0 ? value : undefined;
  };
}

// Parses a dotenv-style file into key/value pairs without shell expansion; missing file yields {}.
function parseEnvLocal(path: string): Record<string, string> {
  if (!existsSync(path)) {
    return {};
  }

  const parsed: Record<string, string> = {};
  for (const rawLine of readFileSync(path, "utf8").split(/\r?\n/u)) {
    const line = rawLine.trim();
    if (line.length === 0 || line.startsWith("#")) {
      continue;
    }
    const equalsIndex = line.indexOf("=");
    if (equalsIndex <= 0) {
      continue;
    }
    const key = line.slice(0, equalsIndex).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/u.test(key)) {
      continue;
    }
    parsed[key] = line
      .slice(equalsIndex + 1)
      .trim()
      .replace(/^(["'])(.*)\1$/u, "$2");
  }

  return parsed;
}
