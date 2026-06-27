import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const envFile = join(process.cwd(), ".env.local");

function parseEnvFile(path) {
  if (!existsSync(path)) {
    return {};
  }

  const entries = {};
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) {
      continue;
    }
    const separator = trimmed.indexOf("=");
    const key = trimmed.slice(0, separator).trim();
    const rawValue = trimmed.slice(separator + 1).trim();
    entries[key] = rawValue.replace(/^['"]|['"]$/g, "");
  }
  return entries;
}

function getProviderConfig() {
  const fileEnv = process.env.PERSONA_AGENT_SKIP_ENV_FILE === "1" ? {} : parseEnvFile(envFile);
  return {
    baseUrl: process.env.TEXT_BASE_URL || fileEnv.TEXT_BASE_URL || "",
    endpointId: process.env.TEXT_ENDPOINT_ID || fileEnv.TEXT_ENDPOINT_ID || "",
    apiKey: process.env.TEXT_API_KEY || fileEnv.TEXT_API_KEY || ""
  };
}

function writeResult(result) {
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
}

async function main() {
  const config = getProviderConfig();
  const missing = [];

  if (!config.baseUrl) missing.push("TEXT_BASE_URL");
  if (!config.endpointId) missing.push("TEXT_ENDPOINT_ID");
  if (!config.apiKey) missing.push("TEXT_API_KEY");

  if (missing.length > 0) {
    writeResult({
      status: "provider-unavailable",
      reason: "missing-env",
      missing
    });
    process.exitCode = 1;
    return;
  }

  const response = await fetch(`${config.baseUrl.replace(/\/$/, "")}/responses`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.apiKey}`
    },
    body: JSON.stringify({
      model: config.endpointId,
      store: false,
      stream: false,
      input: [
        {
          role: "user",
          content: [{ type: "input_text", text: "Reply with OK." }]
        }
      ]
    }),
    signal: AbortSignal.timeout(30_000)
  });

  if (!response.ok) {
    writeResult({
      status: "provider-unavailable",
      reason: "http-error",
      httpStatus: response.status,
      body: await response.text()
    });
    process.exitCode = 1;
    return;
  }

  const body = await response.json();
  writeResult({
    status: "provider-healthy",
    responseId: typeof body.id === "string" ? body.id : undefined
  });
}

main().catch((error) => {
  writeResult({
    status: "provider-unavailable",
    reason: "request-failed",
    message: error instanceof Error ? error.message : String(error)
  });
  process.exitCode = 1;
});
