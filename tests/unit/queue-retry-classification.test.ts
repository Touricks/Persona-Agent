import { z } from "zod";
import { describe, expect, it } from "vitest";

import {
  classifyQueueError,
  QueueRuntimeError
} from "../../apps/worker/src/runtime/retry-classification.js";

describe("queue retry classification", () => {
  it("classifies dependency-unavailable errors as retryable", () => {
    const result = classifyQueueError(
      new QueueRuntimeError({
        code: "dependency_unavailable",
        message: "Redis is unavailable.",
        recoverability: "retry"
      })
    );

    expect(result).toMatchObject({
      errorCode: "dependency_unavailable",
      retryable: true,
      final: false,
      recoverability: "retry"
    });
  });

  it("classifies payload validation failures as final", () => {
    const error = z.object({ value: z.string() }).strict().safeParse({ value: 1 }).error;
    const result = classifyQueueError(error);

    expect(result).toMatchObject({
      errorCode: "schema_validation_failed",
      retryable: false,
      final: true,
      recoverability: "revise_input"
    });
  });

  it("classifies provider transient and provider contract failures differently", () => {
    expect(
      classifyQueueError(
        new QueueRuntimeError({
          code: "provider_failed",
          message: "Provider timed out.",
          recoverability: "retry"
        })
      )
    ).toMatchObject({ retryable: true, final: false });

    expect(
      classifyQueueError(
        new QueueRuntimeError({
          code: "schema_validation_failed",
          message: "Provider returned invalid structured output.",
          recoverability: "retry_after_schema_fix"
        })
      )
    ).toMatchObject({ retryable: false, final: true });
  });
});
