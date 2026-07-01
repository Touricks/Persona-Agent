// Server-side Trace Console helper for resolving the current Next web origin.
import { headers } from "next/headers";

// Resolves the current request origin so server components can call same-origin Next proxy routes.
export async function resolveTraceConsoleWebBaseUrl(): Promise<string> {
  const headerList = await headers();
  const host = headerList.get("x-forwarded-host") ?? headerList.get("host");
  if (host === null || host.length === 0) {
    return process.env.PERSONA_WEB_BASE_URL ?? process.env.NEXT_PUBLIC_PERSONA_WEB_BASE_URL ?? "";
  }
  const forwardedProto = headerList.get("x-forwarded-proto");
  const protocol = forwardedProto ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");

  return `${protocol}://${host}`;
}
