// Repository for user account persistence (credentials never leave this file as plain values).
import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { userSchema, type User } from "@persona-memory/contracts";

export type UserRepositoryErrorCode = "USER_NOT_FOUND" | "USER_EMAIL_TAKEN";

export interface CreateUserRepositoryInput {
  email: string;
  passwordHash: string;
  userId?: string;
}

// Internal credential row used only by AuthService password verification, never returned to the browser.
export interface UserCredentialRecord {
  id: string;
  email: string;
  passwordHash: string;
  createdAt: Date;
  updatedAt: Date;
}

interface UserRow {
  id: string;
  email: string;
  createdAt: Date;
  updatedAt: Date;
}

export class UserRepositoryError extends Error {
  readonly code: UserRepositoryErrorCode;

  // Creates a typed repository error for API mapping.
  constructor(code: UserRepositoryErrorCode, message: string) {
    super(message);
    this.name = "UserRepositoryError";
    this.code = code;
  }
}

export class UserRepository {
  private readonly pool: Pool;

  // Creates a repository backed by a pg Pool.
  constructor(pool: Pool) {
    this.pool = pool;
  }

  // Creates a durable user account row with an already-hashed password.
  async createUser(input: CreateUserRepositoryInput): Promise<User> {
    const id = input.userId ?? prefixedId("user");
    try {
      const result = await this.pool.query<UserRow>(
        `INSERT INTO users (id, email, password_hash)
         VALUES ($1, $2, $3)
         RETURNING id, email, created_at AS "createdAt", updated_at AS "updatedAt"`,
        [id, input.email, input.passwordHash]
      );

      return mapUserRow(requiredFirstRow(result.rows, "user insert"));
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new UserRepositoryError("USER_EMAIL_TAKEN", "Email is already registered.");
      }
      throw error;
    }
  }

  // Reads the credential row (including password hash) used to verify a login attempt.
  async getUserCredentialByEmail(email: string): Promise<UserCredentialRecord | undefined> {
    const result = await this.pool.query<UserCredentialRecord>(
      `SELECT id, email, password_hash AS "passwordHash", created_at AS "createdAt", updated_at AS "updatedAt"
         FROM users
        WHERE email = $1`,
      [email]
    );

    return result.rows[0];
  }

  // Reads a public user DTO by id for session resolution.
  async getUserById(userId: string): Promise<User | undefined> {
    const result = await this.pool.query<UserRow>(
      `SELECT id, email, created_at AS "createdAt", updated_at AS "updatedAt" FROM users WHERE id = $1`,
      [userId]
    );
    const row = result.rows[0];

    return row === undefined ? undefined : mapUserRow(row);
  }
}

// Detects a Postgres unique-constraint violation without importing pg error types.
function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && (error as { code?: string }).code === "23505";
}

// Generates repository-owned ids with a stable semantic prefix.
function prefixedId(prefix: string): string {
  return `${prefix}_${randomUUID()}`;
}

// Returns the first row or fails loudly for impossible empty RETURNING results.
function requiredFirstRow<Row>(rows: Row[], context: string): Row {
  const row = rows[0];
  if (row === undefined) {
    throw new Error(`Expected ${context} to return a row.`);
  }

  return row;
}

// Maps a PostgreSQL user row into the public user DTO.
function mapUserRow(row: UserRow): User {
  return userSchema.parse({
    id: row.id,
    email: row.email,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  });
}
