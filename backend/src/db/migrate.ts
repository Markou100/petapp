import fs from 'fs';
import path from 'path';
import { Pool } from 'pg';

const OLD_SETUP_MESSAGE =
  'This database was created by the old setup. Reset it before migrating; see backend/README.md.';

async function tableExists(pool: Pool, name: string): Promise<boolean> {
  const res = await pool.query('SELECT to_regclass($1) AS t', [`public.${name}`]);
  return res.rows[0].t !== null;
}

// Applies the SQL files in `dir` that have not been applied yet, in name order.
// Returns the names of the files it applied.
export async function migrate(pool: Pool, dir: string = path.join(process.cwd(), 'migrations')): Promise<string[]> {
  if (!(await tableExists(pool, 'schema_migrations'))) {
    if (await tableExists(pool, 'users')) {
      throw new Error(OLD_SETUP_MESSAGE);
    }
    await pool.query(
      `CREATE TABLE schema_migrations (
         filename TEXT PRIMARY KEY,
         applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
       )`
    );
  }

  const done = new Set(
    (await pool.query('SELECT filename FROM schema_migrations')).rows.map((r) => r.filename as string)
  );
  const files = fs
    .readdirSync(dir)
    .filter((f) => /^\d+_.+\.sql$/.test(f))
    .sort();

  const applied: string[] = [];
  for (const file of files) {
    if (done.has(file)) continue;

    const sql = fs.readFileSync(path.join(dir, file), 'utf8');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [file]);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw new Error(`Migration ${file} failed: ${(error as Error).message}`);
    } finally {
      client.release();
    }
    applied.push(file);
  }

  return applied;
}
