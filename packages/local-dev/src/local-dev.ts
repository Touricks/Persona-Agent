// Local runtime orchestration for PersonaMemory development and test commands.
import { spawn, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, openSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, parse, resolve } from "node:path";

type ServiceName = "api" | "web" | "worker";
type Env = Record<string, string | undefined>;

interface ManagedService {
  name: ServiceName;
  pid: number;
  cwd: string;
  command: string[];
  logPath: string;
  startedAt: string;
  port?: number;
}

interface ServicesState {
  services: Partial<Record<ServiceName, ManagedService>>;
}

interface RunCommandResult {
  stdout: string;
  stderr: string;
  status: number;
}

interface WorkerQueueDepth {
  queueName: string;
  waiting: number;
  active: number;
  delayed: number;
  failed: number;
  completed: number;
}

interface WorkerReadiness {
  redisPing: string;
  queues: WorkerQueueDepth[];
}

const apiPort = 8787;
const webPort = 3000;
const apiHealthUrl = `http://127.0.0.1:${apiPort}/api/system/health`;
const apiWorkspaceUrl = `http://127.0.0.1:${apiPort}/api/workspaces`;
const webRootUrl = `http://127.0.0.1:${webPort}/`;
const defaultWebBaseUrl = `http://127.0.0.1:${webPort}`;
const stateRelativePath = "runtime/dev-state/services.json";
const testUserRelativePath = "runtime/dev-state/test-user.json";
const logDirRelativePath = "runtime/dev-logs";

// Dispatches one local development CLI command.
export async function runLocalDevCli(args: readonly string[], cwd = findRepoRoot(process.cwd())): Promise<void> {
  const command = args[0];
  const commandArgs = args.slice(1);

  try {
    switch (command) {
      case "dev:start":
        await startRuntime({ cwd, createTestWorkspace: false });
        break;
      case "test-user:start":
        await startRuntime({ cwd, createTestWorkspace: true });
        break;
      case "test:restart":
        await restartRuntime(cwd);
        break;
      case "integration:reset-start":
        await resetAndStartRuntime(cwd, commandArgs);
        break;
      case "services:stop":
        stopManagedServices(cwd);
        break;
      case "provider:check":
        await checkProvider(cwd);
        break;
      default:
        throw new Error(`Unknown local-dev command '${command ?? ""}'.`);
    }
  } catch (error) {
    console.error(redactSecretText(error instanceof Error ? error.message : String(error)));
    process.exitCode = 1;
  }
}

// Finds the monorepo root from a package or app working directory.
function findRepoRoot(startCwd: string): string {
  let current = resolve(startCwd);
  const root = parse(current).root;

  while (true) {
    if (existsSync(join(current, "pnpm-workspace.yaml")) && existsSync(join(current, "docker-compose.yml"))) {
      return current;
    }
    if (current === root) {
      return resolve(startCwd);
    }
    current = dirname(current);
  }
}

// Copies .env.example to .env.local only when .env.local is absent.
export function ensureEnvLocal(cwd: string): "created" | "existing" {
  const envLocalPath = join(cwd, ".env.local");
  const envExamplePath = join(cwd, ".env.example");

  if (existsSync(envLocalPath)) {
    return "existing";
  }
  if (!existsSync(envExamplePath)) {
    throw new Error(".env.local is missing and .env.example was not found.");
  }

  copyFileSync(envExamplePath, envLocalPath);
  return "created";
}

// Redacts secret-bearing environment fragments from operator-visible messages.
export function redactSecretText(text: string): string {
  return text
    .replace(/(TEXT_API_KEY|S3_SECRET_ACCESS_KEY|REDIS_URL|DATABASE_URL)=\S+/giu, "$1=[redacted]")
    .replace(/postgres:\/\/[^@\s]+@/giu, "postgres://[redacted]@")
    .replace(/redis:\/\/[^@\s]+@/giu, "redis://[redacted]@")
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gu, "Bearer [redacted]");
}

// Verifies destructive reset has explicit confirmation.
export function requireResetConfirmation(args: readonly string[]): void {
  if (!args.includes("--yes")) {
    throw new Error("Refusing destructive reset without --yes.");
  }
}

// Verifies reset targets point at local Compose services only.
export function assertLocalResetTargets(env: Env): void {
  assertLocalUrl(env.DATABASE_URL ?? "postgres://persona_memory:persona_memory@localhost:5433/persona_memory", "DATABASE_URL", [
    "5433"
  ]);
  assertLocalUrl(env.REDIS_URL ?? "redis://localhost:6380", "REDIS_URL", ["6380"]);
  assertLocalUrl(env.S3_ENDPOINT ?? "http://localhost:9000", "S3_ENDPOINT", ["9000"]);
}

// Removes state entries for processes that are no longer alive.
export function pruneStaleServices(state: ServicesState, isAlive: (pid: number) => boolean): ServicesState {
  const next: ServicesState = { services: {} };

  for (const serviceName of serviceNames()) {
    const service = state.services[serviceName];
    if (service !== undefined && isAlive(service.pid)) {
      next.services[serviceName] = service;
    }
  }

  return next;
}

// Classifies whether an occupied port belongs to a reusable managed service.
export function assertNoUnmanagedPortConflict(input: {
  cwd: string;
  port: number;
  service: ManagedService | undefined;
  portPid: number | undefined;
  isAlive: (pid: number) => boolean;
}): void {
  if (input.portPid === undefined) {
    return;
  }

  if (
    input.service !== undefined &&
    input.service.cwd === input.cwd &&
    input.isAlive(input.service.pid)
  ) {
    return;
  }

  throw new Error(`Port ${input.port} is already in use by unmanaged pid ${input.portPid}.`);
}

// Starts the local runtime and optionally bootstraps one test workspace.
async function startRuntime(input: { cwd: string; createTestWorkspace: boolean }): Promise<void> {
  const envStatus = ensureEnvLocal(input.cwd);
  if (envStatus === "created") {
    console.log("Created .env.local from .env.example.");
  }

  startDockerDependencies(input.cwd);
  runCommand("pnpm", ["db:migrate"], input.cwd);
  await startApplicationServices(input.cwd);

  if (input.createTestWorkspace) {
    const workspace = await createTestWorkspace(input.cwd);
    const webUrl = `${defaultWebBaseUrl}/workspaces/${workspace.id}`;
    writeJsonFile(join(input.cwd, testUserRelativePath), {
      workspace,
      webUrl,
      createdAt: new Date().toISOString()
    });
    console.log(`test_workspace_url=${webUrl}`);
  }
}

// Restarts repo-managed app services without clearing product data.
async function restartRuntime(cwd: string): Promise<void> {
  startDockerDependencies(cwd);
  stopManagedServices(cwd);
  await startApplicationServices(cwd);
}

// Performs destructive local reset and restarts the full runtime.
async function resetAndStartRuntime(cwd: string, args: readonly string[]): Promise<void> {
  requireResetConfirmation(args);
  const env = loadRuntimeEnv(cwd);
  assertLocalResetTargets(env);
  stopManagedServices(cwd);
  runCommand("docker", ["compose", "down", "-v", "--remove-orphans"], cwd);
  startDockerDependencies(cwd);
  runCommand("pnpm", ["db:migrate"], cwd);
  await startApplicationServices(cwd);
  await verifyResetState(cwd, env);
}

// Starts Docker dependencies. The MinIO bucket is provisioned by the API at startup via
// ArtifactStore.ensureBucket(), so no separate init container/step is required here.
function startDockerDependencies(cwd: string): void {
  runCommand("docker", ["compose", "up", "-d", "postgres", "redis", "minio", "qdrant"], cwd);
  runCommand("docker", ["compose", "ps"], cwd);
}

// Starts or reuses managed API, Web, and Worker services.
async function startApplicationServices(cwd: string): Promise<void> {
  await startManagedService({
    cwd,
    name: "api",
    command: ["pnpm", "--filter", "@persona-memory/api", "dev"],
    port: apiPort,
    readinessUrl: apiHealthUrl
  });
  await startManagedService({
    cwd,
    name: "web",
    command: ["pnpm", "dev:web"],
    port: webPort,
    readinessUrl: webRootUrl,
    envOverrides: {
      PERSONA_MEMORY_API_BASE_URL: `http://127.0.0.1:${apiPort}`,
      NEXT_PUBLIC_PERSONA_MEMORY_API_BASE_URL: ""
    }
  });
  await startManagedService({
    cwd,
    name: "worker",
    command: ["pnpm", "--filter", "@persona-memory/worker", "dev"]
  });
  const workerReadiness = readWorkerReadiness(cwd);
  console.log(formatWorkerReadiness(workerReadiness));
  console.log(`api_health_url=${apiHealthUrl}`);
  console.log(`web_url=${defaultWebBaseUrl}`);
  console.log(`logs_dir=${join(cwd, logDirRelativePath)}`);
}

// Starts one managed service unless an existing managed instance is healthy.
async function startManagedService(input: {
  cwd: string;
  name: ServiceName;
  command: string[];
  port?: number;
  readinessUrl?: string;
  envOverrides?: Env;
}): Promise<void> {
  const state = pruneStaleServices(readServiceState(input.cwd), isPidAlive);
  const existing = state.services[input.name];

  if (input.port !== undefined) {
    assertNoUnmanagedPortConflict({
      cwd: input.cwd,
      port: input.port,
      service: existing,
      portPid: findPortPid(input.port),
      isAlive: isPidAlive
    });
  }

  if (existing !== undefined && existing.cwd === input.cwd && isPidAlive(existing.pid)) {
    if (input.readinessUrl !== undefined) {
      await waitForHttpOk(input.readinessUrl, 30_000);
    }
    writeServiceState(input.cwd, state);
    console.log(`${input.name}=reused pid=${existing.pid}`);
    return;
  }

  const service = spawnManagedService(input);
  state.services[input.name] = service;
  writeServiceState(input.cwd, state);
  if (input.readinessUrl !== undefined) {
    await waitForHttpOk(input.readinessUrl, 60_000);
  } else {
    await waitForProcessAlive(service.pid, 10_000);
  }
  console.log(`${input.name}=started pid=${service.pid} log=${service.logPath}`);
}

// Spawns one detached managed service process and returns its state record.
function spawnManagedService(input: {
  cwd: string;
  name: ServiceName;
  command: string[];
  port?: number;
  envOverrides?: Env;
}): ManagedService {
  const logPath = buildLogPath(input.cwd, input.name);
  mkdirSync(dirname(logPath), { recursive: true });
  const logFd = openSync(logPath, "a");
  const [command, ...args] = input.command;
  if (command === undefined) {
    throw new Error(`Cannot start ${input.name}: empty command.`);
  }

  const child = spawn(command, args, {
    cwd: input.cwd,
    detached: true,
    env: { ...process.env, ...input.envOverrides },
    stdio: ["ignore", logFd, logFd]
  });
  if (child.pid === undefined) {
    throw new Error(`Cannot start ${input.name}: child process pid was not assigned.`);
  }
  child.unref();

  const service: ManagedService = {
    name: input.name,
    pid: child.pid,
    cwd: input.cwd,
    command: input.command,
    logPath,
    startedAt: new Date().toISOString()
  };
  if (input.port !== undefined) {
    service.port = input.port;
  }
  return service;
}

// Stops only repo-managed service process groups recorded in runtime state.
function stopManagedServices(cwd: string): void {
  const state = readServiceState(cwd);

  for (const serviceName of serviceNames()) {
    const service = state.services[serviceName];
    if (service === undefined) {
      continue;
    }
    if (!isPidAlive(service.pid)) {
      delete state.services[serviceName];
      continue;
    }
    if (service.cwd !== cwd || getProcessCwd(service.pid) !== cwd) {
      console.warn(`${serviceName}=skip pid=${service.pid} reason=cwd-mismatch`);
      continue;
    }

    terminateProcessGroup(service.pid);
    delete state.services[serviceName];
    console.log(`${serviceName}=stopped pid=${service.pid}`);
  }

  writeServiceState(cwd, state);
}

// Creates a test workspace through the Product API.
async function createTestWorkspace(cwd: string): Promise<{ id: string; displayName: string }> {
  const displayName = `Local Test Workspace ${new Date().toISOString()}`;
  const response = await fetch(apiWorkspaceUrl, {
    method: "POST",
    headers: {
      "content-type": "application/json"
    },
    body: JSON.stringify({ displayName })
  });
  const body = await response.json() as { workspace?: { id?: unknown; displayName?: unknown } };

  if (!response.ok || typeof body.workspace?.id !== "string" || typeof body.workspace.displayName !== "string") {
    throw new Error(`Failed to create test workspace through Product API. HTTP ${response.status}.`);
  }

  mkdirSync(join(cwd, "runtime/dev-state"), { recursive: true });
  return {
    id: body.workspace.id,
    displayName: body.workspace.displayName
  };
}

// Verifies that destructive reset produced empty product, queue, and object-store state.
async function verifyResetState(cwd: string, env: Env): Promise<void> {
  const workspaceResponse = await fetch(apiWorkspaceUrl, { cache: "no-store" });
  const workspaceBody = await workspaceResponse.json() as { workspaces?: unknown[] };
  if (!workspaceResponse.ok || !Array.isArray(workspaceBody.workspaces) || workspaceBody.workspaces.length !== 0) {
    throw new Error("Reset verification failed: workspace list is not empty.");
  }

  const readiness = readWorkerReadiness(cwd);
  const nonEmptyQueue = readiness.queues.find(
    (queue) => queue.waiting + queue.active + queue.delayed + queue.failed + queue.completed > 0
  );
  if (nonEmptyQueue !== undefined) {
    throw new Error(`Reset verification failed: queue ${nonEmptyQueue.queueName} is not empty.`);
  }

  assertMinioBucketEmpty(cwd, env);
  console.log("reset_verification=passed");
}

// Checks the configured external provider endpoint with a real Responses API call.
async function checkProvider(cwd: string): Promise<void> {
  const env = loadRuntimeEnv(cwd);
  const baseUrl = requiredEnv(env, "TEXT_BASE_URL").replace(/\/responses\/?$/u, "").replace(/\/$/u, "");
  const endpointId = requiredEnv(env, "TEXT_ENDPOINT_ID");
  const apiKey = requiredEnv(env, "TEXT_API_KEY");
  const response = await fetch(`${baseUrl}/responses`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${apiKey}`,
      "content-type": "application/json"
    },
    body: JSON.stringify({
      model: endpointId,
      store: false,
      stream: false,
      max_output_tokens: 1024,
      input: [
        {
          role: "user",
          content: [{ type: "input_text", text: "Say exactly ok and nothing else." }]
        }
      ]
    })
  });
  const body = await response.json() as { id?: unknown; status?: unknown; output?: unknown; error?: { message?: string } };
  const status = typeof body.status === "string" ? body.status : "unknown";
  const outputTextLength = extractProviderOutputTextLength(body.output);

  console.log(`provider_http=${response.status}`);
  console.log(`provider_status=${status}`);
  console.log(`provider_response_id=${typeof body.id === "string" ? "present" : "missing"}`);
  console.log(`provider_output_text_length=${outputTextLength}`);

  if (!response.ok || status !== "completed") {
    const message = typeof body.error?.message === "string" ? body.error.message : "Provider check failed.";
    throw new Error(redactSecretText(message));
  }
}

// Reads and merges .env.local with the current process environment.
function loadRuntimeEnv(cwd: string): Env {
  const env: Env = { ...process.env };
  const envLocalPath = join(cwd, ".env.local");

  if (!existsSync(envLocalPath)) {
    return env;
  }

  for (const [key, value] of Object.entries(parseEnvFile(envLocalPath))) {
    if (env[key] === undefined) {
      env[key] = value;
    }
  }
  return env;
}

// Parses a dotenv file into key-value pairs without shell expansion.
function parseEnvFile(path: string): Env {
  const parsed: Env = {};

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
    parsed[key] = stripEnvValueQuotes(line.slice(equalsIndex + 1).trim());
  }

  return parsed;
}

// Removes matching single or double quotes from a dotenv value.
function stripEnvValueQuotes(value: string): string {
  const first = value.at(0);
  const last = value.at(-1);

  if ((first === "\"" && last === "\"") || (first === "'" && last === "'")) {
    return value.slice(1, -1);
  }

  return value;
}

// Returns one required environment value or throws a redacted error.
function requiredEnv(env: Env, key: string): string {
  const value = env[key];
  if (value === undefined || value.length === 0) {
    throw new Error(`Missing required provider config: ${key}.`);
  }
  return value;
}

// Verifies a URL uses localhost and one expected port.
function assertLocalUrl(value: string, key: string, allowedPorts: readonly string[]): void {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${key} is not a valid URL.`);
  }

  if (!isLocalHostname(url.hostname) || !allowedPorts.includes(url.port)) {
    throw new Error(`${key} must target local Compose port ${allowedPorts.join(" or ")}.`);
  }
}

// Returns whether a hostname is safe for local destructive reset.
function isLocalHostname(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
}

// Runs a command with inherited stdio and throws on failure.
function runCommand(command: string, args: readonly string[], cwd: string): void {
  console.log(`$ ${[command, ...args].join(" ")}`);
  const result = spawnSync(command, args, {
    cwd,
    stdio: "inherit",
    env: process.env
  });

  if (result.status !== 0) {
    throw new Error(`Command failed: ${[command, ...args].join(" ")}`);
  }
}

// Runs a command and captures stdout and stderr for programmatic checks.
function runCommandCapture(command: string, args: readonly string[], cwd: string): RunCommandResult {
  const result = spawnSync(command, args, {
    cwd,
    encoding: "utf8",
    env: process.env
  });

  return {
    stdout: result.stdout,
    stderr: result.stderr,
    status: result.status ?? 1
  };
}

// Reads worker readiness by invoking the worker package readiness script.
function readWorkerReadiness(cwd: string): WorkerReadiness {
  const result = runCommandCapture("pnpm", ["--filter", "@persona-memory/worker", "ready", "--", "--json"], cwd);
  if (result.status !== 0) {
    throw new Error(`Worker readiness failed: ${redactSecretText(result.stderr || result.stdout)}`);
  }

  return parseWorkerReadinessOutput(result.stdout);
}

// Parses worker readiness stdout while tolerating package-manager banner lines.
export function parseWorkerReadinessOutput(stdout: string): WorkerReadiness {
  const jsonStart = stdout.indexOf("{");
  const jsonEnd = stdout.lastIndexOf("}");
  if (jsonStart === -1 || jsonEnd < jsonStart) {
    throw new Error("Worker readiness output did not contain a JSON payload.");
  }

  return JSON.parse(stdout.slice(jsonStart, jsonEnd + 1)) as WorkerReadiness;
}

// Formats worker readiness as a compact operator message.
function formatWorkerReadiness(readiness: WorkerReadiness): string {
  const queueSummary = readiness.queues
    .map((queue) => `${queue.queueName}:w${queue.waiting}/a${queue.active}/d${queue.delayed}/f${queue.failed}/c${queue.completed}`)
    .join(" ");
  return `worker_redis=${readiness.redisPing} queues=${queueSummary}`;
}

// Verifies MinIO bucket contains no objects after destructive reset.
function assertMinioBucketEmpty(cwd: string, env: Env): void {
  const bucket = env.S3_BUCKET ?? "persona-memory-local";
  const result = runCommandCapture(
    "docker",
    [
      "compose",
      "exec",
      "-T",
      "minio",
      "sh",
      "-c",
      "bucket=\"$1\"; mc alias set local http://127.0.0.1:9000 \"$MINIO_ROOT_USER\" \"$MINIO_ROOT_PASSWORD\" >/dev/null && mc ls --recursive \"local/$bucket\"",
      "sh",
      bucket
    ],
    cwd
  );

  if (result.status !== 0) {
    throw new Error(`MinIO reset verification failed: ${redactSecretText(result.stderr || result.stdout)}`);
  }
  if (result.stdout.trim().length > 0) {
    throw new Error("Reset verification failed: MinIO bucket is not empty.");
  }
}

// Waits until an HTTP endpoint returns a 2xx response.
async function waitForHttpOk(url: string, timeoutMs: number): Promise<void> {
  const startedAt = Date.now();
  let lastError = "";

  while (Date.now() - startedAt < timeoutMs) {
    try {
      const response = await fetch(url, { cache: "no-store" });
      if (response.ok) {
        return;
      }
      lastError = `HTTP ${response.status}`;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
    await sleep(500);
  }

  throw new Error(`Timed out waiting for ${url}: ${lastError}`);
}

// Waits until a spawned process remains alive long enough to be considered started.
async function waitForProcessAlive(pid: number, timeoutMs: number): Promise<void> {
  const startedAt = Date.now();

  while (Date.now() - startedAt < timeoutMs) {
    if (isPidAlive(pid)) {
      return;
    }
    await sleep(200);
  }

  throw new Error(`Timed out waiting for pid ${pid}.`);
}

// Sleeps for the requested number of milliseconds.
function sleep(ms: number): Promise<void> {
  return new Promise((resolveSleep) => setTimeout(resolveSleep, ms));
}

// Reads persisted service state, returning an empty state when absent or invalid.
function readServiceState(cwd: string): ServicesState {
  const path = join(cwd, stateRelativePath);
  if (!existsSync(path)) {
    return { services: {} };
  }

  try {
    return JSON.parse(readFileSync(path, "utf8")) as ServicesState;
  } catch {
    return { services: {} };
  }
}

// Writes service state to runtime/dev-state/services.json.
function writeServiceState(cwd: string, state: ServicesState): void {
  writeJsonFile(join(cwd, stateRelativePath), state);
}

// Writes one JSON file with parent directory creation.
function writeJsonFile(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

// Builds a stable log file path for one service start.
function buildLogPath(cwd: string, name: ServiceName): string {
  const timestamp = new Date().toISOString().replace(/[:.]/gu, "-");
  return join(cwd, logDirRelativePath, `${name}-${timestamp}.log`);
}

// Returns the managed local service names in stop order.
function serviceNames(): ServiceName[] {
  return ["worker", "web", "api"];
}

// Checks whether one process id is currently alive.
function isPidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

// Finds the process id listening on a TCP port, if any.
function findPortPid(port: number): number | undefined {
  const result = runCommandCapture("lsof", ["-nP", `-iTCP:${port}`, "-sTCP:LISTEN", "-Fp"], process.cwd());
  if (result.status !== 0) {
    return undefined;
  }

  const pidLine = result.stdout.split(/\r?\n/u).find((line) => line.startsWith("p"));
  if (pidLine === undefined) {
    return undefined;
  }

  const pid = Number.parseInt(pidLine.slice(1), 10);
  return Number.isFinite(pid) ? pid : undefined;
}

// Reads the current working directory for a process id using macOS lsof output.
function getProcessCwd(pid: number): string | undefined {
  const result = runCommandCapture("lsof", ["-a", "-p", String(pid), "-d", "cwd", "-Fn"], process.cwd());
  if (result.status !== 0) {
    return undefined;
  }

  const cwdLine = result.stdout.split(/\r?\n/u).find((line) => line.startsWith("n"));
  return cwdLine === undefined ? undefined : resolve(cwdLine.slice(1));
}

// Terminates a detached process group, falling back to the single process id.
function terminateProcessGroup(pid: number): void {
  try {
    process.kill(-pid, "SIGTERM");
  } catch {
    try {
      process.kill(pid, "SIGTERM");
    } catch {
      return;
    }
  }
}

// Extracts output_text length from a Responses API output array.
function extractProviderOutputTextLength(output: unknown): number {
  if (!Array.isArray(output)) {
    return 0;
  }

  let length = 0;
  for (const item of output) {
    if (!isRecord(item) || !Array.isArray(item.content)) {
      continue;
    }
    for (const content of item.content) {
      if (isRecord(content) && content.type === "output_text" && typeof content.text === "string") {
        length += content.text.length;
      }
    }
  }
  return length;
}

// Narrows an unknown value into a string-keyed record.
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
