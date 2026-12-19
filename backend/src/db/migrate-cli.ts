import { pool } from '../config/db';
import { migrate } from './migrate';
import { waitForDatabase } from './wait';

waitForDatabase(pool)
  .then(() => migrate(pool))
  .then((applied) => {
    console.log(applied.length ? `Applied: ${applied.join(', ')}` : 'Database is up to date');
    return pool.end();
  })
  .catch((error) => {
    console.error(error.message || error.code || error);
    process.exit(1);
  });
