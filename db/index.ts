import { Pool, type QueryResultRow } from 'pg';
import { attachDatabasePool } from '@vercel/functions';
let pool: Pool | undefined;
function getPool() {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL_POOLED || process.env.DATABASE_URL || process.env.POSTGRES_URL;
    if (!connectionString) throw new Error('Database is not configured. Set DATABASE_URL in the Vercel project.');
    pool = new Pool({ connectionString, max: 5, idleTimeoutMillis: 5000, connectionTimeoutMillis: 10000 });
    attachDatabasePool(pool);
  }
  return pool;
}
export async function query<T extends QueryResultRow = QueryResultRow>(sql: string, values: unknown[] = []) {
  return getPool().query<T>(sql, values);
}

// A small adapter retains the existing scoring route's atomic revision checks.
// SQL is authored in the application; values always use bound parameters.
export const database = {
  prepare(sql: string) {
    let i = 0;
    const text = sql.replace(/\?/g, () => `$${++i}`).replace('ORDER BY rowid DESC', 'ORDER BY created_at DESC');
    const statement = (values: unknown[]) => ({
      async first<T extends QueryResultRow>() { return (await query<T>(text, values)).rows[0] ?? null; },
      async all<T extends QueryResultRow>() { return { results: (await query<T>(text, values)).rows }; },
      async run() { return { meta: { changes: (await query(text, values)).rowCount ?? 0 } }; },
    });
    return { bind: (...values: unknown[]) => statement(values), ...statement([]) };
  },
};
