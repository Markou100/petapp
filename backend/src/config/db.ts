import { Pool, types } from 'pg';
import { env } from './env';

// A calendar date (a birthday, a vaccination day) has no time zone. Left to the
// driver it becomes a moment at local midnight and is sent out a day early.
// Keep it as the text the database holds: YYYY-MM-DD.
types.setTypeParser(types.builtins.DATE, (value) => value);

export const pool = new Pool({
  connectionString: env.databaseUrl,
});
