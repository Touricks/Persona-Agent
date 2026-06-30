// Redis runtime configuration helpers for BullMQ worker infrastructure.
import { WorkerDependencyError } from "./errors";

export interface RedisRuntimeConfig {
  redisUrl: string;
  envName: string;
  keyPrefix: string;
}

type Env = Record<string, string | undefined>;

interface RedisRuntimeConfigOptions {
  envName?: string;
}

const defaultRedisUrl = "redis://localhost:6380";

// Loads Redis runtime config without printing secret-bearing values.
export function loadRedisRuntimeConfig(env: Env = process.env, options: RedisRuntimeConfigOptions = {}): RedisRuntimeConfig {
  const redisUrl = env.REDIS_URL ?? defaultRedisUrl;
  if (redisUrl.length === 0) {
    throw new WorkerDependencyError("Missing required Redis setting: REDIS_URL");
  }

  const envName = options.envName ?? env.PERSONA_ENV ?? "local";
  return {
    redisUrl,
    envName,
    keyPrefix: `persona-memory:${envName}:queue:v1`
  };
}
