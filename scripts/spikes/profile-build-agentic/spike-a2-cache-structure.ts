// Spike A2 (B1): implicit-cache key structure probe for per-section prompt layout decisions.
// Determines whether differing instructions or payload-prefix edits break the cache hit, which decides
// where per-section guidance must live (shared prefix first, section-specific text last) in B4/B5 prompts.
import { buildSpikeProviderInput, loadSpikeEnv, loadSpikeInputFixture, postSpikeResponses, spikeExtractionInstructions, type SpikeInputFixture } from "./spike-shared";

// Reports one probe call's cache evidence under a short label.
async function probe(label: string, env: ReturnType<typeof loadSpikeEnv>, providerInput: unknown, instructions: string): Promise<void> {
  const result = await postSpikeResponses(env, { providerInput, maxOutputTokens: 32, instructions });
  console.log(`spike-a2 ${label} http=${result.httpStatus} latencyMs=${result.latencyMs} usage=${JSON.stringify(result.usage)}`);
  if (result.errorBody !== undefined) {
    console.log(`spike-a2 ${label} error=${result.errorBody}`);
  }
}

// Clones the fixture payload with a single message text replaced at the given position.
function withMessageEdited(fixture: SpikeInputFixture, index: number, text: string): Record<string, unknown> {
  const clone = structuredClone(buildSpikeProviderInput(fixture)) as { messages: Array<{ text: string }> };
  const target = clone.messages.at(index);
  if (target !== undefined) {
    target.text = text;
  }

  return clone as unknown as Record<string, unknown>;
}

// Runs the four structure probes sequentially against the already-primed cache entry.
async function main(): Promise<void> {
  const repoRoot = process.cwd();
  const env = loadSpikeEnv(repoRoot);
  const fixture = loadSpikeInputFixture(repoRoot);
  const baseInput = buildSpikeProviderInput(fixture);

  await probe("control-identical", env, baseInput, spikeExtractionInstructions);
  await probe("instructions-variant", env, baseInput, `SECTION GUIDANCE VARIANT.\n${spikeExtractionInstructions}`);
  await probe("suffix-edit(last-message)", env, withMessageEdited(fixture, -1, "SPIKE-EDITED-TAIL"), spikeExtractionInstructions);
  await probe("prefix-edit(first-message)", env, withMessageEdited(fixture, 0, "SPIKE-EDITED-HEAD"), spikeExtractionInstructions);
}

main().catch((error) => {
  console.error(`spike-a2 failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
