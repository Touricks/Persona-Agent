// Resolves the current request origin so server components can call same-origin Next proxy routes.
import { headers } from "next/headers";

// Forwards the incoming session cookie so server components stay authenticated on same-origin proxy calls.
export async function resolveTraceConsoleRequestHeaders(): Promise<Record<string, string>> {
  const headerList = await headers();
  const cookie = headerList.get("cookie");

  return cookie === null || cookie.length === 0 ? {} : { cookie };
}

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
