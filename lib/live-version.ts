import { sql } from "drizzle-orm";
import { getDb } from "../db";

// A number per kind of data that is different after any saved change, however it was made. It adds up Postgres' own
// count of rows written per table, so nothing has to be recorded by the app. A change shows up within a second or so.
// It may also change without new data (an undone change, a database restart), which only costs one extra reload.
export type LiveVersion = { data: string; notifications: string };

export async function liveVersion(): Promise<LiveVersion> {
  const result = await getDb().execute(sql`
    SELECT COALESCE(SUM(n_tup_ins + n_tup_upd + n_tup_del) FILTER (WHERE relname NOT IN ('notifications', 'daily_runs')), 0)::text AS data,
      COALESCE(SUM(n_tup_ins + n_tup_upd + n_tup_del) FILTER (WHERE relname = 'notifications'), 0)::text AS notifications
    FROM pg_stat_user_tables WHERE schemaname = 'public'`);
  return result.rows[0] as LiveVersion;
}
