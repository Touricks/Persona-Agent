import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import * as schema from "./schema/index.js";

export type PersonaAgentDatabase = NodePgDatabase<typeof schema>;

export interface CreateDatabaseOptions {
  connectionString?: string;
  pool?: Pool;
}

export interface DatabaseRuntime {
  db: PersonaAgentDatabase;
  pool: Pool;
  ping(): Promise<boolean>;
  close(): Promise<void>;
  transaction<T>(operation: (database: PersonaAgentDatabase) => Promise<T>): Promise<T>;
}

export function createDatabase(options: CreateDatabaseOptions = {}): DatabaseRuntime {
  const pool = options.pool ?? new Pool({ connectionString: options.connectionString ?? process.env.DATABASE_URL });
  const db = drizzle(pool, { schema });

  return {
    db,
    pool,
    async ping() {
      const result = await pool.query<{ ok: number }>("select 1 as ok");
      return result.rows[0]?.ok === 1;
    },
    async close() {
      await pool.end();
    },
    async transaction(operation) {
      return db.transaction(async (tx) => operation(tx as PersonaAgentDatabase));
    }
  };
}

let sharedDatabase: DatabaseRuntime | undefined;
let sharedConnectionString: string | undefined;

export function getDb(connectionString?: string): DatabaseRuntime {
  if (!sharedDatabase || sharedConnectionString !== connectionString) {
    sharedDatabase = createDatabase(connectionString ? { connectionString } : {});
    sharedConnectionString = connectionString;
  }
  return sharedDatabase;
}

export async function closeDb(): Promise<void> {
  if (!sharedDatabase) {
    return;
  }
  const database = sharedDatabase;
  sharedDatabase = undefined;
  sharedConnectionString = undefined;
  await database.close();
}
