import { createConfiguredLlmProvider, type LlmProvider } from "@persona-agent/ai";

import type { ApiEnv } from "./env.js";

export interface ProviderEnvironmentProfile {
  providerName: string | null;
  model: string | null;
  endpoint: string | null;
  hasCredentials: boolean;
  healthStatus: "healthy" | "unhealthy";
  reason: string | null;
}

export interface ApiProviderConfig {
  apiKey: string;
  profile: {
    providerName: string;
    model: string;
    endpoint: string;
    healthStatus: "healthy";
  };
}

export interface QueueReadinessProfile {
  configured: boolean;
  redactedUrl: string;
  recoverability: "none" | "retry";
}

export interface ProviderReadinessProfile {
  status: "provider-healthy" | "provider-unavailable";
  endpoint: string | null;
  model: string | null;
  apiKey: "[redacted]" | null;
  reason: string | null;
}

export function getProviderEnvironmentProfile(env: ApiEnv): ProviderEnvironmentProfile {
  if (!env.textBaseUrl || !env.textEndpointId || !env.textApiKey) {
    const missing = [
      !env.textBaseUrl ? "TEXT_BASE_URL" : null,
      !env.textEndpointId ? "TEXT_ENDPOINT_ID" : null,
      !env.textApiKey ? "TEXT_API_KEY" : null
    ].filter((value): value is string => value !== null);
    return {
      providerName: "text",
      model: env.textEndpointId ?? null,
      endpoint: env.textBaseUrl ?? null,
      hasCredentials: Boolean(env.textApiKey),
      healthStatus: "unhealthy",
      reason: `missing ${missing.join(", ")}`
    };
  }

  return {
    providerName: "text",
    model: env.textEndpointId,
    endpoint: env.textBaseUrl,
    hasCredentials: true,
    healthStatus: "healthy",
    reason: null
  };
}

export function createProviderConfigFromApiEnv(env: ApiEnv): ApiProviderConfig | null {
  const profile = getProviderEnvironmentProfile(env);
  if (profile.healthStatus !== "healthy" || !env.textApiKey || !profile.model || !profile.endpoint) {
    return null;
  }

  return {
    apiKey: env.textApiKey,
    profile: {
      providerName: profile.providerName ?? "text",
      model: profile.model,
      endpoint: profile.endpoint,
      healthStatus: "healthy"
    }
  };
}

export function createProviderFromApiEnv(env: ApiEnv): LlmProvider {
  const config = createProviderConfigFromApiEnv(env);
  if (!config) {
    const profile = getProviderEnvironmentProfile(env);
    throw new Error(`provider-unavailable: ${profile.reason ?? "missing TEXT provider configuration"}`);
  }
  return createConfiguredLlmProvider(config);
}

export function maybeCreateProviderFromApiEnv(env: ApiEnv): LlmProvider | undefined {
  const config = createProviderConfigFromApiEnv(env);
  return config ? createConfiguredLlmProvider(config) : undefined;
}

export function getQueueReadinessProfile(env: ApiEnv): QueueReadinessProfile {
  return {
    configured: Boolean(env.redisUrl),
    redactedUrl: redactRedisUrl(env.redisUrl),
    recoverability: env.redisUrl ? "none" : "retry"
  };
}

export function getProviderReadinessProfile(env: ApiEnv): ProviderReadinessProfile {
  const profile = getProviderEnvironmentProfile(env);
  return {
    status: profile.healthStatus === "healthy" ? "provider-healthy" : "provider-unavailable",
    endpoint: profile.endpoint,
    model: profile.model,
    apiKey: profile.hasCredentials ? "[redacted]" : null,
    reason: profile.reason
  };
}

function redactRedisUrl(value: string): string {
  try {
    const url = new URL(value);
    url.username = "";
    url.password = "";
    return url.toString().replace(/\/$/, url.pathname === "/" ? "" : "/");
  } catch {
    return "[redacted-redis-url]";
  }
}
