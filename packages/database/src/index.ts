import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema.js';

/**
 * Fallback connection string for local development if DATABASE_URL is not provided
 * in the environment variables.
 */
const connectionString = process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/docintel';

/**
 * Singleton PostgreSQL client and Drizzle database instance.
 * 
 * This is the primary export used by the `api` and `web` applications to interact 
 * with the database. It is instantiated once per Node process.
 * 
 * Note: `prepare: false` is required by pgBouncer and many serverless Postgres providers.
 */
export const client = postgres(connectionString, { prepare: false });
export const db = drizzle(client, { schema });

/**
 * Factory function for creating isolated database connections.
 * 
 * This is heavily utilized by the `worker` application and in automated testing.
 * BullMQ background workers often need isolated connection pools to prevent 
 * transaction locks and connection exhaustion during high-concurrency processing.
 * 
 * @param dbUrl - Optional override connection string
 * @returns A fresh, fully-typed Drizzle ORM instance
 */
export function createDb(dbUrl?: string) {
  const connStr = dbUrl || connectionString;
  const pgClient = postgres(connStr, { prepare: false });
  return drizzle(pgClient, { schema });
}

/** 
 * Exported type definition for the fully configured database instance.
 * Useful for dependency injection in service classes.
 */
export type Database = ReturnType<typeof createDb>;

export * from './schema.js';
