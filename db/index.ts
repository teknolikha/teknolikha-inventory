import { neon } from "@neondatabase/serverless";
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

export function getDb() {
  database ??= createDb();
  return database;
}
