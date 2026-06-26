import { NextResponse } from "next/server";
import { z } from "zod";
import { attitudeCardSchema, evidenceSpanSchema, workspaceIdSchema } from "@persona-agent/contracts";

const requestSchema = z
  .object({
    workspaceId: workspaceIdSchema,
    questionText: z.string().min(1),
    cards: z.array(attitudeCardSchema),
    evidenceSpans: z.array(evidenceSpanSchema)
  })
  .strict();

export async function POST(request: Request) {
  const parsed = requestSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: { code: "invalid_request", message: parsed.error.message } },
      { status: 400 }
    );
  }

  try {
    const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://127.0.0.1:8787";
    const response = await fetch(`${apiBaseUrl.replace(/\/+$/, "")}/api/workspaces/${parsed.data.workspaceId}/transfer-answer-preview`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        questionText: parsed.data.questionText,
        cards: parsed.data.cards,
        evidenceSpans: parsed.data.evidenceSpans
      })
    });

    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
      return NextResponse.json(
        {
          error: {
            code: "provider_failed",
            message: `provider-unavailable: ${body?.error?.message ?? "API provider runtime unavailable"}`
          }
        },
        { status: response.status }
      );
    }

    return NextResponse.json(await response.json());
  } catch (error) {
    const message = error instanceof Error ? error.message : "provider-unavailable";
    return NextResponse.json(
      {
        error: {
          code: "provider_failed",
          message: `provider-unavailable: ${message}`
        }
      },
      { status: 503 }
    );
  }
}
