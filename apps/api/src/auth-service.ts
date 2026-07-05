// Auth API service: registration, login, logout, and session cookie issuance/verification.
import { randomUUID } from "node:crypto";
import { hash as hashPassword, verify as verifyPassword } from "@node-rs/argon2";
import { SignJWT, jwtVerify } from "jose";
import {
  logoutResponseSchema,
  sessionResponseSchema,
  type LoginRequest,
  type LogoutResponse,
  type RegisterRequest,
  type SessionResponse,
  type User
} from "@persona-memory/contracts";
import { SessionRepository, UserRepository, UserRepositoryError, sessionDurationMs } from "@persona-memory/db";
import { ApiError } from "./errors";

export const authSessionCookieName = "pm_session";
export const authSessionCookieMaxAgeSeconds = Math.floor(sessionDurationMs / 1000);

export interface AuthServiceDependencies {
  userRepository: UserRepository;
  sessionRepository: SessionRepository;
  jwtSecret: Uint8Array;
}

export interface AuthSessionIssued {
  sessionResponse: SessionResponse;
  sessionCookieValue: string;
}

export class AuthService {
  private readonly userRepository: UserRepository;
  private readonly sessionRepository: SessionRepository;
  private readonly jwtSecret: Uint8Array;

  // Creates the auth service with repository and signing key dependencies.
  constructor(dependencies: AuthServiceDependencies) {
    this.userRepository = dependencies.userRepository;
    this.sessionRepository = dependencies.sessionRepository;
    this.jwtSecret = dependencies.jwtSecret;
  }

  // Creates a new user account and an initial signed-in session.
  async register(request: RegisterRequest): Promise<AuthSessionIssued> {
    const passwordHash = await hashPassword(request.password);
    let user: User;
    try {
      user = await this.userRepository.createUser({ email: request.email, passwordHash });
    } catch (error) {
      if (error instanceof UserRepositoryError && error.code === "USER_EMAIL_TAKEN") {
        throw new ApiError(409, "AUTH_EMAIL_TAKEN", "Email is already registered.");
      }
      throw error;
    }

    return this.issueSession(user);
  }

  // Verifies credentials and issues a session for an existing user.
  async login(request: LoginRequest): Promise<AuthSessionIssued> {
    const credential = await this.userRepository.getUserCredentialByEmail(request.email);
    const passwordMatches = credential !== undefined && (await verifyPassword(credential.passwordHash, request.password).catch(() => false));
    if (credential === undefined || !passwordMatches) {
      throw new ApiError(401, "AUTH_INVALID_CREDENTIALS", "Email or password is incorrect.");
    }

    const user = await this.userRepository.getUserById(credential.id);
    if (user === undefined) {
      throw new ApiError(401, "AUTH_INVALID_CREDENTIALS", "Email or password is incorrect.");
    }

    return this.issueSession(user);
  }

  // Deletes the durable session row referenced by a verified session cookie.
  async logout(sessionCookieValue: string | undefined): Promise<LogoutResponse> {
    const claims = sessionCookieValue === undefined ? undefined : await this.tryVerifySessionCookie(sessionCookieValue);
    if (claims !== undefined) {
      await this.sessionRepository.deleteSession(claims.sessionId);
    }

    return logoutResponseSchema.parse({ loggedOutAt: new Date().toISOString() });
  }

  // Resolves the authenticated user for a verified, non-expired session cookie.
  async getSessionUser(sessionCookieValue: string | undefined): Promise<SessionResponse> {
    const userId = await this.requireAuthenticatedUserId(sessionCookieValue);
    const user = await this.userRepository.getUserById(userId);
    if (user === undefined) {
      throw new ApiError(401, "AUTH_SESSION_INVALID", "Session is no longer valid.");
    }

    return sessionResponseSchema.parse({ user });
  }

  // Verifies a session cookie's signature and its durable session row, returning the owning user id.
  async requireAuthenticatedUserId(sessionCookieValue: string | undefined): Promise<string> {
    if (sessionCookieValue === undefined) {
      throw new ApiError(401, "AUTH_SESSION_REQUIRED", "Sign in is required for this request.");
    }

    const claims = await this.tryVerifySessionCookie(sessionCookieValue);
    if (claims === undefined) {
      throw new ApiError(401, "AUTH_SESSION_INVALID", "Session is no longer valid.");
    }

    const session = await this.sessionRepository.getValidSession(claims.sessionId);
    if (session === undefined || session.userId !== claims.userId) {
      throw new ApiError(401, "AUTH_SESSION_INVALID", "Session is no longer valid.");
    }

    return session.userId;
  }

  // Creates a durable session row and signs the compact JWT cookie value that carries it.
  private async issueSession(user: User): Promise<AuthSessionIssued> {
    const sessionId = randomUUID();
    const expiresAt = new Date(Date.now() + sessionDurationMs);
    await this.sessionRepository.createSession({ sessionId, userId: user.id, expiresAt });

    const sessionCookieValue = await new SignJWT({ sid: sessionId })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(user.id)
      .setIssuedAt()
      .setExpirationTime(Math.floor(expiresAt.getTime() / 1000))
      .sign(this.jwtSecret);

    return { sessionResponse: sessionResponseSchema.parse({ user }), sessionCookieValue };
  }

  // Verifies the session JWT signature and shape, returning undefined on any failure.
  private async tryVerifySessionCookie(sessionCookieValue: string): Promise<{ userId: string; sessionId: string } | undefined> {
    try {
      const { payload } = await jwtVerify(sessionCookieValue, this.jwtSecret);
      if (typeof payload.sub !== "string" || typeof payload.sid !== "string") {
        return undefined;
      }

      return { userId: payload.sub, sessionId: payload.sid };
    } catch {
      return undefined;
    }
  }
}
