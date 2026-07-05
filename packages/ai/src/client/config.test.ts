// Unit tests for TEXT_* provider config loading and base URL normalization.
import { expect, test } from "vitest";
import { loadTextProviderConfig, normalizeResponsesBaseUrl } from "./config";
import { ArkResponsesClientError } from "./errors";

test("loadTextProviderConfig returns normalized config from complete environments", () => {
  const config = loadTextProviderConfig({
    TEXT_BASE_URL: "https://provider.example/api/v3/responses/",
    TEXT_ENDPOINT_ID: "endpoint_x",
    TEXT_API_KEY: "key_x",
    TEXT_TIMEOUT_MS: "45000"
  });

  expect(config).toEqual({
    baseUrl: "https://provider.example/api/v3",
    endpointId: "endpoint_x",
    apiKey: "key_x",
    timeoutMs: 45000
  });
});

test("loadTextProviderConfig lists every missing variable without leaking values", () => {
  const failure = (() => {
    try {
      loadTextProviderConfig({ TEXT_BASE_URL: "https://provider.example/api/v3" });
      return undefined;
    } catch (error) {
      return error;
    }
  })();

  expect(failure).toBeInstanceOf(ArkResponsesClientError);
  expect((failure as Error).message).toBe("Missing provider config: TEXT_ENDPOINT_ID, TEXT_API_KEY.");
});

test("loadTextProviderConfig ignores invalid timeout values", () => {
  const config = loadTextProviderConfig({
    TEXT_BASE_URL: "https://provider.example/api/v3",
    TEXT_ENDPOINT_ID: "endpoint_x",
    TEXT_API_KEY: "key_x",
    TEXT_TIMEOUT_MS: "not-a-number"
  });

  expect(config.timeoutMs).toBeUndefined();
});

test("normalizeResponsesBaseUrl strips trailing responses segments and slashes", () => {
  expect(normalizeResponsesBaseUrl("https://provider.example/api/v3/responses")).toBe("https://provider.example/api/v3");
  expect(normalizeResponsesBaseUrl("https://provider.example/api/v3/")).toBe("https://provider.example/api/v3");
});
