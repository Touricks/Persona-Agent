// Spike A (B1): prompt-cache economics hard gate.
// Sends the same real 1567-message extraction payload twice and reports usage/cached-token fields,
// deciding whether shared-prefix caching makes multi-call per-section extraction affordable.
import { buildSpikeProviderInput, loadSpikeEnv, loadSpikeInputFixture, postSpikeResponses } from "./spike-shared";

// Runs two identical structured calls back-to-back and prints usage evidence for the cache gate.
async function main(): Promise<void> {
  const repoRoot = process.cwd();
  const env = loadSpikeEnv(repoRoot);
  const fixture = loadSpikeInputFixture(repoRoot);
  const providerInput = buildSpikeProviderInput(fixture);
  const payloadChars = JSON.stringify(providerInput).length;
  console.log(`spike-a payloadChars=${payloadChars} messages=${fixture.messages.length} sources=${fixture.sources.length}`);

  for (const attempt of [1, 2]) {
    const result = await postSpikeResponses(env, { providerInput, maxOutputTokens: 64 });
    console.log(`spike-a attempt=${attempt} http=${result.httpStatus} latencyMs=${result.latencyMs} status=${String(result.providerStatus)} responseId=${String(result.responseId)}`);
    console.log(`spike-a attempt=${attempt} usage=${JSON.stringify(result.usage)}`);
    if (result.errorBody !== undefined) {
      console.log(`spike-a attempt=${attempt} error=${result.errorBody}`);
    }
  }

  for (const attempt of [3, 4]) {
    const result = await postSpikeResponses(env, { providerInput, maxOutputTokens: 64, cachingEnabled: true });
    console.log(`spike-a caching-enabled attempt=${attempt} http=${result.httpStatus} latencyMs=${result.latencyMs} status=${String(result.providerStatus)} responseId=${String(result.responseId)}`);
    console.log(`spike-a caching-enabled attempt=${attempt} usage=${JSON.stringify(result.usage)}`);
    if (result.errorBody !== undefined) {
      console.log(`spike-a caching-enabled attempt=${attempt} error=${result.errorBody}`);
    }
  }
}

main().catch((error) => {
  console.error(`spike-a failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
