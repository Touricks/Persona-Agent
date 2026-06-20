import type { Context } from "hono";
import type { ZodTypeAny } from "zod";

export async function parseJson<T extends ZodTypeAny>(c: Context, schema: T) {
  const raw = await c.req.json();
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false as const, response: c.json({ code: "bad_request", message: parsed.error.message }, 400) };
  }
  return { ok: true as const, data: parsed.data };
}
