export type ApiEnv = {
  port: number;
  databaseUrl: string;
  redisUrl: string;
  textApiKey?: string;
  textBaseUrl?: string;
  textEndpointId?: string;
};

export function readApiEnv(env: NodeJS.ProcessEnv = process.env): ApiEnv {
  return {
    port: Number(env.API_PORT ?? 8787),
    databaseUrl:
      env.DATABASE_URL ?? "postgres://persona_agent:persona_agent@localhost:5433/persona_agent",
    redisUrl: env.REDIS_URL ?? "redis://localhost:6380",
    ...(env.TEXT_API_KEY ? { textApiKey: env.TEXT_API_KEY } : {}),
    ...(env.TEXT_BASE_URL ? { textBaseUrl: env.TEXT_BASE_URL } : {}),
    ...(env.TEXT_ENDPOINT_ID ? { textEndpointId: env.TEXT_ENDPOINT_ID } : {})
  };
}
