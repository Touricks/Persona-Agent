// Spike C (B1): Ark rate-limit behavior under per-section fan-out concurrency.
// Phase 1 fires 5 parallel tiny structured calls; phase 2 fires 3 parallel full-payload calls,
// recording HTTP status, latency, rate-limit headers, and any 429/5xx bodies for the fan-out decision.
import { buildSpikeProviderInput, loadSpikeEnv, loadSpikeInputFixture, postSpikeResponses, type SpikeCallResult, type SpikeEnv } from "./spike-shared";

// Fires one labelled wave of parallel calls and prints per-call evidence lines.
async function runWave(env: SpikeEnv, label: string, providerInputs: unknown[]): Promise<void> {
  const results: SpikeCallResult[] = await Promise.all(
    providerInputs.map((providerInput) => postSpikeResponses(env, { providerInput, maxOutputTokens: 32 }))
  );
  results.forEach((result, index) => {
    const rate = Object.keys(result.rateLimitHeaders).length > 0 ? ` rateHeaders=${JSON.stringify(result.rateLimitHeaders)}` : "";
    console.log(`spike-c ${label} call=${index + 1} http=${result.httpStatus} latencyMs=${result.latencyMs}${rate}`);
    if (result.errorBody !== undefined) {
      console.log(`spike-c ${label} call=${index + 1} error=${result.errorBody}`);
    }
  });
}

// Runs both concurrency waves against the real endpoint.
async function main(): Promise<void> {
  const repoRoot = process.cwd();
  const env = loadSpikeEnv(repoRoot);
  const fixture = loadSpikeInputFixture(repoRoot);

  const tinyInputs = Array.from({ length: 5 }, (_, index) => ({
    probe: `spike-c-tiny-${index + 1}`,
    messages: fixture.messages.slice(0, 3)
  }));
  await runWave(env, "wave1-tiny-x5", tinyInputs);

  const fullPayload = buildSpikeProviderInput(fixture);
  await runWave(env, "wave2-full-x3", [fullPayload, fullPayload, fullPayload]);
}

main().catch((error) => {
  console.error(`spike-c failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
