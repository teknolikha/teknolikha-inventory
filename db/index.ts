import { AsyncLocalStorage } from "node:async_hooks";
import { drizzle as socketDb } from "drizzle-orm/neon-serverless";
import { neon, Pool, type PoolClient } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import * as schema from "./schema";

type Database = ReturnType<typeof createDb>;

let database: Database | undefined;

function createDb() {
  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    throw new Error(
      "DATABASE_URL is unavailable. Add the Neon pooled connection string to this environment before using the database.",
    );
  }

  return drizzle(neon(connectionString), { schema });
}

// All helpers called by one mutation share its connection, including the audit entry.
const activeWrite = new AsyncLocalStorage<ReturnType<typeof createWriteDb>>();
function createWriteDb(client: PoolClient) {
  return socketDb(client, { schema });
}

export async function withWriteTransaction<T>(work: () => Promise<T>) {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const result = await activeWrite.run(createWriteDb(client), work);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
}

export function getDb() {
  const write = activeWrite.getStore();
  if (write) return write;
  database ??= createDb();
  return database;
}
