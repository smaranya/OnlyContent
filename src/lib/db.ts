import { Pool, QueryResult, QueryResultRow } from "pg";

/**
 * Neon PostgreSQL connection pool.
 *
 * Uses DATABASE_URL from .env.local which should be the Neon connection string
 * in the format: postgresql://user:password@ep-xxxx.us-east-2.aws.neon.tech/neondb?sslmode=require
 *
 * Lazy initialization prevents build-time errors when DATABASE_URL is not set during static analysis.
 */

const globalForPg = globalThis as unknown as {
  pgPool: Pool | undefined;
};

export function getPool(): Pool {
  if (!globalForPg.pgPool) {
    if (!process.env.DATABASE_URL) {
      throw new Error(
        "DATABASE_URL is not set. Copy .env.local.example to .env.local and fill in your Neon connection string."
      );
    }

    globalForPg.pgPool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
      ssl: { rejectUnauthorized: false },
    });
  }

  return globalForPg.pgPool;
}

export const pool = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  query: <R extends QueryResultRow = any>(
    text: string,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    params?: any[]
  ): Promise<QueryResult<R>> => {
    return getPool().query<R>(text, params);
  },
};
