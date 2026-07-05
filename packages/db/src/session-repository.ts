// Repository for session persistence, keyed by the SHA-256 hash of the raw session token.
import type { Pool } from "pg";

export const sessionDurationMs = 30 * 24 * 60 * 60 * 1000;
const sessionRenewalThresholdMs = sessionDurationMs / 2;

export interface CreateSessionRepositoryInput {
  sessionId: string;
  userId: string;
  expiresAt: Date;
}

export interface SessionRecord {
  id: string;
  userId: string;
  expiresAt: Date;
}

export class SessionRepository {
  private readonly pool: Pool;

  // Creates a repository backed by a pg Pool.
  constructor(pool: Pool) {
    this.pool = pool;
  }

  // Creates a durable session row for a hashed session token.
  async createSession(input: CreateSessionRepositoryInput): Promise<SessionRecord> {
    await this.pool.query(`INSERT INTO sessions (id, user_id, expires_at) VALUES ($1, $2, $3)`, [
      input.sessionId,
      input.userId,
      input.expiresAt
    ]);

    return { id: input.sessionId, userId: input.userId, expiresAt: input.expiresAt };
  }

  // Reads a non-expired session by its hashed id, sliding the expiry forward when past the renewal threshold.
  async getValidSession(sessionId: string): Promise<SessionRecord | undefined> {
    const result = await this.pool.query<{ id: string; userId: string; expiresAt: Date }>(
      `SELECT id, user_id AS "userId", expires_at AS "expiresAt" FROM sessions WHERE id = $1`,
      [sessionId]
    );
    const row = result.rows[0];
    if (row === undefined || row.expiresAt.getTime() <= Date.now()) {
      return undefined;
    }

    if (row.expiresAt.getTime() - Date.now() < sessionRenewalThresholdMs) {
      const renewedExpiresAt = new Date(Date.now() + sessionDurationMs);
      await this.pool.query(`UPDATE sessions SET expires_at = $2 WHERE id = $1`, [sessionId, renewedExpiresAt]);
      return { id: row.id, userId: row.userId, expiresAt: renewedExpiresAt };
    }

    return row;
  }

  // Deletes one session row on logout.
  async deleteSession(sessionId: string): Promise<void> {
    await this.pool.query(`DELETE FROM sessions WHERE id = $1`, [sessionId]);
  }
}
