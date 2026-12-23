import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const globalForDb = globalThis as unknown as {
  conn?: postgres.Sql;
};

const connectionString = process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/khazin";
if (!process.env.DATABASE_URL) {
  // Local default for dev/import scripts.
}

export const conn =
  globalForDb.conn ??
  postgres(connectionString, {
    max: 5,
    idle_timeout: 20,
    connect_timeout: 10,
  });

if (process.env.NODE_ENV !== "production") globalForDb.conn = conn;

export const db = drizzle(conn, { schema });
export type Db = typeof db;
