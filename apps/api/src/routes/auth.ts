// Register, login, logout, and session routes backed by AuthService and a signed session cookie.
import type { FastifyInstance } from "fastify";
import {
  loginRequestSchema,
  registerRequestSchema,
  type LoginRequest,
  type LogoutResponse,
  type RegisterRequest,
  type SessionResponse
} from "@persona-memory/contracts";
import { authSessionCookieMaxAgeSeconds, authSessionCookieName, type AuthService } from "../auth-service";
import { ApiError } from "../errors";
import type { OpenApiRoute } from "../openapi";
import { registerZodRoute } from "../zod-route";

// Registers the auth API routes.
export function registerAuthRoutes(app: FastifyInstance, routes: OpenApiRoute[], authService: AuthService | undefined): void {
  registerZodRoute<Record<string, never>, RegisterRequest, SessionResponse>(
    app,
    {
      method: "post",
      url: "/api/auth/register",
      operationId: "registerUser",
      summary: "Register a user account",
      tags: ["auth"],
      responseDescription: "Registered user and session",
      bodySchema: registerRequestSchema,
      // Creates a user account and signs the browser in with a new session cookie.
      handler: async ({ body, reply }) => {
        const { sessionResponse, sessionCookieValue } = await requireAuthService(authService).register(body);
        setSessionCookie(reply, sessionCookieValue);
        reply.status(201);
        return sessionResponse;
      }
    },
    routes
  );

  registerZodRoute<Record<string, never>, LoginRequest, SessionResponse>(
    app,
    {
      method: "post",
      url: "/api/auth/login",
      operationId: "loginUser",
      summary: "Log in with email and password",
      tags: ["auth"],
      responseDescription: "Authenticated user and session",
      bodySchema: loginRequestSchema,
      // Verifies credentials and signs the browser in with a new session cookie.
      handler: async ({ body, reply }) => {
        const { sessionResponse, sessionCookieValue } = await requireAuthService(authService).login(body);
        setSessionCookie(reply, sessionCookieValue);
        return sessionResponse;
      }
    },
    routes
  );

  registerZodRoute<Record<string, never>, Record<string, never>, LogoutResponse>(
    app,
    {
      method: "post",
      url: "/api/auth/logout",
      operationId: "logoutUser",
      summary: "Log out and revoke the current session",
      tags: ["auth"],
      responseDescription: "Logout confirmation",
      // Revokes the durable session row and clears the session cookie.
      handler: async ({ request, reply }) => {
        const cookies = (request as typeof request & { cookies?: Record<string, string | undefined> }).cookies ?? {};
        const response = await requireAuthService(authService).logout(cookies[authSessionCookieName]);
        reply.clearCookie(authSessionCookieName, { path: "/" });
        return response;
      }
    },
    routes
  );

  registerZodRoute<Record<string, never>, Record<string, never>, SessionResponse>(
    app,
    {
      method: "get",
      url: "/api/auth/session",
      operationId: "getSession",
      summary: "Read the current session's user",
      tags: ["auth"],
      responseDescription: "Authenticated user",
      // Reads the authenticated user for the current session cookie.
      handler: async ({ request }) => {
        const cookies = (request as typeof request & { cookies?: Record<string, string | undefined> }).cookies ?? {};
        return requireAuthService(authService).getSessionUser(cookies[authSessionCookieName]);
      }
    },
    routes
  );
}

// Sets the httpOnly, same-site session cookie after a successful register/login.
function setSessionCookie(reply: import("fastify").FastifyReply, sessionCookieValue: string): void {
  reply.setCookie(authSessionCookieName, sessionCookieValue, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: authSessionCookieMaxAgeSeconds
  });
}

// Resolves the configured auth service or returns a typed readiness error.
function requireAuthService(authService: AuthService | undefined): AuthService {
  if (authService === undefined) {
    throw new ApiError(503, "API_DEPENDENCY_MISSING", "Auth service is not configured.");
  }

  return authService;
}
