import bcrypt from 'bcryptjs';
import { Pool } from 'pg';

// Creates the admin account, or resets its password and role if it exists.
export async function createAdmin(pool: Pool, email: string, password: string): Promise<void> {
  const hashed = await bcrypt.hash(password, 10);
  await pool.query(
    `INSERT INTO users (email, password, role) VALUES ($1, $2, 'admin')
     ON CONFLICT (email) DO UPDATE SET password = EXCLUDED.password, role = 'admin', updated_at = NOW()`,
    [email, hashed]
  );
}
