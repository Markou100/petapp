import 'dotenv/config';
import { pool } from '../config/db';
import { migrate } from './migrate';

migrate(pool)
  .then((applied) => {
    console.log(applied.length ? `Applied: ${applied.join(', ')}` : 'Database is up to date');
    return pool.end();
  })
  .catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
