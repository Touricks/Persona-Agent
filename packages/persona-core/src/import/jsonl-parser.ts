import { canonicalInputMessageSchema, type CanonicalInputMessage } from "@persona-agent/contracts";

export interface ParseCanonicalJsonlInput {
  text: string;
}

export interface JsonlRejection {
  lineNumber: number;
  reason: string;
}

export interface ParsedCanonicalJsonl {
  messages: CanonicalInputMessage[];
  rejections: JsonlRejection[];
}

export function parseCanonicalJsonl(input: ParseCanonicalJsonlInput): ParsedCanonicalJsonl {
  const messages: CanonicalInputMessage[] = [];
  const rejections: JsonlRejection[] = [];
  const lines = input.text.split(/\n/u).filter((line) => line.trim().length > 0);

  for (const [index, line] of lines.entries()) {
    const lineNumber = index + 1;
    try {
      const parsed = JSON.parse(line) as unknown;
      const expectedRejection = readExpectedRejection(parsed);
      const result = canonicalInputMessageSchema.safeParse(parsed);
      if (result.success && !expectedRejection) {
        messages.push(result.data);
      } else {
        rejections.push({
          lineNumber,
          reason: expectedRejection ?? firstZodReason(result.error)
        });
      }
    } catch {
      rejections.push({
        lineNumber,
        reason: "invalid json"
      });
    }
  }

  return { messages, rejections };
}

function readExpectedRejection(value: unknown): string | undefined {
  if (typeof value !== "object" || value === null || !("expectedRejection" in value)) {
    return undefined;
  }
  const expectedRejection = (value as { expectedRejection?: unknown }).expectedRejection;
  return typeof expectedRejection === "string" ? expectedRejection : undefined;
}

function firstZodReason(error: unknown): string {
  if (!error || typeof error !== "object" || !("issues" in error)) {
    return "invalid canonical input message";
  }
  const issues = (error as { issues?: Array<{ message?: string }> }).issues;
  return issues?.[0]?.message ?? "invalid canonical input message";
}
