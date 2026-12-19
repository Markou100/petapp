import { Pool } from 'pg';

// Waits until the database accepts a query, for servers that start before it is ready.
export async function waitForDatabase(pool: Pool, attempts: number = 30, delayMs: number = 1000): Promise<void> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      await pool.query('SELECT 1');
      return;
    } catch (error) {
      lastError = error;
      if (attempt < attempts) {
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
  }
  const reason = (lastError as any)?.message || (lastError as any)?.code || String(lastError);
  throw new Error(`Could not reach the database after ${attempts} attempts: ${reason}`);
}
