export type WorkerEnv = {
  databaseUrl: string;
  redisUrl: string;
};

export function readWorkerEnv(env: NodeJS.ProcessEnv = process.env): WorkerEnv {
  return {
    databaseUrl:
      env.DATABASE_URL ?? "postgres://persona_agent:persona_agent@localhost:5433/persona_agent",
    redisUrl: env.REDIS_URL ?? "redis://localhost:6380"
  };
}
