import 'dotenv/config';
import { pool } from '../config/db';
import { createAdmin } from './create-admin';

const email = process.env.ADMIN_EMAIL;
const password = process.env.ADMIN_PASSWORD;

if (!email || !password) {
  console.error('Set ADMIN_EMAIL and ADMIN_PASSWORD.');
  process.exit(1);
}
if (password.length < 12) {
  console.error('ADMIN_PASSWORD must be at least 12 characters.');
  process.exit(1);
}

createAdmin(pool, email, password)
  .then(() => {
    console.log(`Admin account ready: ${email}`);
    return pool.end();
  })
  .catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
