// Root-route login-state redirect: verifies the session cookie signature only, no DB call.
import { NextResponse, type NextRequest } from "next/server";
import { jwtVerify } from "jose";

const authSessionCookieName = "pm_session";
const defaultAuthSessionJwtSecret = "persona-memory-local-dev-only-auth-session-secret";

export const config = {
  matcher: ["/"]
};

// Redirects `/` to `/workbench` for a verifiably signed, non-expired session cookie, otherwise to `/landing`.
export default async function proxy(request: NextRequest): Promise<NextResponse> {
  const sessionCookie = request.cookies.get(authSessionCookieName)?.value;
  const isSignedIn = sessionCookie !== undefined && (await verifySessionCookie(sessionCookie));

  return NextResponse.redirect(new URL(isSignedIn ? "/workbench" : "/landing", request.url));
}

// Verifies the session JWT signature and expiry without contacting the Product API.
async function verifySessionCookie(sessionCookie: string): Promise<boolean> {
  try {
    const secret = new TextEncoder().encode(process.env.AUTH_SESSION_JWT_SECRET ?? defaultAuthSessionJwtSecret);
    await jwtVerify(sessionCookie, secret);
    return true;
  } catch {
    return false;
  }
}
