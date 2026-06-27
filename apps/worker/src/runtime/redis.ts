import { createConnection } from "node:net";

import type { RedisOptions } from "bullmq";

import type { Recoverability } from "@persona-agent/contracts";

export interface RedisDependencyStatus {
  ok: boolean;
  recoverability: Recoverability;
  errorCode?: "dependency_unavailable";
}

export function redisConnectionOptions(redisUrl: string): RedisOptions {
  const parsed = new URL(redisUrl);
  return {
    host: parsed.hostname,
    port: parsed.port ? Number(parsed.port) : 6379,
    ...(parsed.username ? { username: decodeURIComponent(parsed.username) } : {}),
    ...(parsed.password ? { password: decodeURIComponent(parsed.password) } : {}),
    ...(parsed.pathname && parsed.pathname !== "/" ? { db: Number(parsed.pathname.slice(1)) } : {}),
    maxRetriesPerRequest: null
  };
}

export async function pingRedis(redisUrl: string): Promise<RedisDependencyStatus> {
  const parsed = new URL(redisUrl);
	try {
		const result = await pingRedisSocket({
			host: parsed.hostname,
			port: parsed.port ? Number(parsed.port) : 6379,
			...(parsed.password ? { password: decodeURIComponent(parsed.password) } : {}),
			timeoutMs: 1_000
		});
    return { ok: result, recoverability: result ? "none" : "retry" };
  } catch {
    return { ok: false, recoverability: "retry", errorCode: "dependency_unavailable" };
  }
}

function pingRedisSocket(input: {
  host: string;
  port: number;
  password?: string;
  timeoutMs: number;
}): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const socket = createConnection({ host: input.host, port: input.port });
    const timeout = setTimeout(() => {
      socket.destroy();
      reject(new Error("Redis ping timed out."));
    }, input.timeoutMs);

    socket.once("connect", () => {
      if (input.password) {
        socket.write(respCommand(["AUTH", input.password]));
      }
      socket.write(respCommand(["PING"]));
    });
    socket.on("data", (chunk) => {
      const text = chunk.toString("utf8");
      if (text.includes("+PONG")) {
        clearTimeout(timeout);
        socket.end();
        resolve(true);
      }
      if (text.startsWith("-")) {
        clearTimeout(timeout);
        socket.destroy();
        reject(new Error("Redis ping failed."));
      }
    });
    socket.once("error", (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    socket.once("close", () => {
      clearTimeout(timeout);
    });
  });
}

function respCommand(parts: string[]): string {
  return `*${parts.length}\r\n${parts.map((part) => `$${Buffer.byteLength(part)}\r\n${part}\r\n`).join("")}`;
}
