import { readFile } from 'node:fs/promises';
import pg from 'pg';
const connectionString = process.env.DATABASE_URL || process.env.POSTGRES_URL;
if (!connectionString) throw new Error('Set DATABASE_URL before deploying. Connect Postgres in Vercel Storage.');
const client = new pg.Client({ connectionString });
await client.connect();
try {
  await client.query('BEGIN');
  await client.query("SELECT pg_advisory_xact_lock(769421)");
  await client.query(await readFile(new URL('../db/migrations/001_initial.sql', import.meta.url), 'utf8'));
  await client.query('COMMIT');
  console.log('Postgres schema is ready. Existing events preserved.');
} catch(error) { await client.query('ROLLBACK'); throw error; }
finally { await client.end(); }
