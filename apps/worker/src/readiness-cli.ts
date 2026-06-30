// CLI readiness probe for PersonaMemory BullMQ worker dependencies.
import { BullMqTaskClient } from "./bullmq-task-client";
import { loadEnvLocal } from "./env";
import { collectWorkerReadiness } from "./readiness";
import { loadRedisRuntimeConfig } from "./redis-config";

// Runs the worker readiness probe and prints JSON or human-readable output.
export async function runWorkerReadinessCli(args: readonly string[] = process.argv.slice(2)): Promise<void> {
  loadEnvLocal();
  const jsonOutput = args.includes("--json");
  const config = loadRedisRuntimeConfig();
  const taskClient = new BullMqTaskClient(config);

  try {
    const readiness = await collectWorkerReadiness(taskClient);
    if (jsonOutput) {
      console.log(JSON.stringify(readiness, null, 2));
    } else {
      console.log(`redis=${readiness.redisPing}`);
      for (const queue of readiness.queues) {
        console.log(
          `${queue.queueName}: waiting=${queue.waiting} active=${queue.active} delayed=${queue.delayed} failed=${queue.failed} completed=${queue.completed}`
        );
      }
    }
  } finally {
    await taskClient.close();
  }
}

if (process.argv[1]?.endsWith("readiness-cli.ts") === true) {
  await runWorkerReadinessCli();
}
