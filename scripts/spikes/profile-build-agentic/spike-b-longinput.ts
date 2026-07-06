// Spike B (B1): long-input shape measurement for the whole-payload vs paged-read ADR-012 decision.
// Measures real input tokens for the largest available multi-source scope (1567 messages) with a tiny
// output budget, derives a chars-to-tokens ratio, and extrapolates to the full locked eval dataset size.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { buildSpikeProviderInput, loadSpikeEnv, loadSpikeInputFixture, postSpikeResponses } from "./spike-shared";

// Measures payload input tokens once and prints an extrapolation table against dataset sizes.
async function main(): Promise<void> {
  const repoRoot = process.cwd();
  const env = loadSpikeEnv(repoRoot);
  const fixture = loadSpikeInputFixture(repoRoot);
  const providerInput = buildSpikeProviderInput(fixture);
  const payloadChars = JSON.stringify(providerInput).length;
  const textChars = fixture.messages.reduce((sum, message) => sum + message.text.length, 0);

  const result = await postSpikeResponses(env, { providerInput, maxOutputTokens: 16 });
  console.log(`spike-b http=${result.httpStatus} latencyMs=${result.latencyMs} usage=${JSON.stringify(result.usage)}`);
  if (result.errorBody !== undefined) {
    console.log(`spike-b error=${result.errorBody}`);
    return;
  }
  const usage = result.usage as { input_tokens?: number } | null;
  const inputTokens = usage?.input_tokens;
  if (typeof inputTokens !== "number") {
    console.log("spike-b input_tokens missing from usage; raw usage above is the evidence.");
    return;
  }
  const tokensPerChar = inputTokens / payloadChars;
  console.log(`spike-b messages=${fixture.messages.length} payloadChars=${payloadChars} textChars=${textChars} inputTokens=${inputTokens} tokensPerPayloadChar=${tokensPerChar.toFixed(4)}`);

  const datasetDir = join(repoRoot, "eval/data/genshin-multisource/sources");
  let datasetChars = 0;
  for (const file of readdirSync(datasetDir)) {
    const path = join(datasetDir, file);
    if (statSync(path).isFile()) {
      datasetChars += readFileSync(path, "utf8").length;
    }
  }
  const overheadRatio = payloadChars / textChars;
  const datasetPayloadEstimate = Math.round(datasetChars * overheadRatio);
  const datasetTokenEstimate = Math.round(datasetPayloadEstimate * tokensPerChar);
  console.log(`spike-b locked dataset raw chars=${datasetChars} estimatedPayloadChars=${datasetPayloadEstimate} estimatedInputTokens=${datasetTokenEstimate}`);
  for (const contextLimit of [131072, 262144]) {
    console.log(`spike-b fits ${contextLimit} token context: measured=${inputTokens <= contextLimit} datasetEstimate=${datasetTokenEstimate <= contextLimit}`);
  }
}

main().catch((error) => {
  console.error(`spike-b failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
