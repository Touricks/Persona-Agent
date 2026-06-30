// Network server entrypoint for the PersonaMemory Fastify Product API.
import { createApiApp } from "./app";

// Starts the Fastify API server when this module is executed directly.
export async function startApiServer(): Promise<void> {
  const app = await createApiApp({ logger: true });
  const port = Number.parseInt(process.env.API_PORT ?? "8787", 10);
  const host = process.env.API_HOST ?? "127.0.0.1";

  await app.listen({ port, host });
}

if (process.argv[1]?.endsWith("server.ts") === true) {
  await startApiServer();
}
