export interface ClosableRuntime {
  close(): Promise<void>;
}

export interface QueueShutdownInput {
  workers?: ClosableRuntime;
  queueEvents?: ClosableRuntime;
  queues?: ClosableRuntime;
  redisConnections?: ClosableRuntime[];
  db?: ClosableRuntime;
  startedAt?: number;
}

export interface QueueShutdownReport {
  workersClosed: boolean;
  queueEventsClosed: boolean;
  queuesClosed: boolean;
  redisConnectionsClosed: boolean;
  dbClosed: boolean;
  durationMs: number;
  forced: boolean;
  errors: string[];
}

export async function shutdownQueueRuntime(input: QueueShutdownInput): Promise<QueueShutdownReport> {
  const startedAt = input.startedAt ?? Date.now();
  const errors: string[] = [];

  const workersClosed = await closeRuntime(input.workers, errors);
  const queueEventsClosed = await closeRuntime(input.queueEvents, errors);
  const queuesClosed = await closeRuntime(input.queues, errors);
  const redisConnectionsClosed = await closeRuntimeList(input.redisConnections ?? [], errors);
  const dbClosed = await closeRuntime(input.db, errors);

  return {
    workersClosed,
    queueEventsClosed,
    queuesClosed,
    redisConnectionsClosed,
    dbClosed,
    durationMs: Date.now() - startedAt,
    forced: errors.length > 0,
    errors
  };
}

async function closeRuntime(runtime: ClosableRuntime | undefined, errors: string[]): Promise<boolean> {
  if (!runtime) {
    return true;
  }
  try {
    await runtime.close();
    return true;
  } catch (error) {
    errors.push(redactCloseError(error));
    return false;
  }
}

async function closeRuntimeList(runtimes: ClosableRuntime[], errors: string[]): Promise<boolean> {
  let closed = true;
  for (const runtime of runtimes) {
    closed = (await closeRuntime(runtime, errors)) && closed;
  }
  return closed;
}

function redactCloseError(error: unknown): string {
  if (!(error instanceof Error)) {
    return "runtime close failed";
  }
  return error.message.replace(/redis:\/\/[^ ]+/gi, "[redacted-redis-url]");
}
