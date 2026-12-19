import { Pool } from 'pg';
import { waitForDatabase } from '../src/db/wait';
import { testPool } from './setup';

test('returns as soon as the database answers', async () => {
  await expect(waitForDatabase(testPool, 3, 10)).resolves.toBeUndefined();
});

test('gives up after the given attempts with a clear message', async () => {
  const unreachable = new Pool({ connectionString: 'postgresql://localhost:1/nothing', connectionTimeoutMillis: 500 });
  await expect(waitForDatabase(unreachable, 3, 10)).rejects.toThrow(
    /Could not reach the database after 3 attempts/
  );
  await unreachable.end();
});

test('keeps trying until the database comes up', async () => {
  let calls = 0;
  const flaky = {
    query: async () => {
      calls += 1;
      if (calls < 3) throw new Error('connect ECONNREFUSED');
      return { rows: [] };
    },
  } as unknown as Pool;
  await waitForDatabase(flaky, 5, 10);
  expect(calls).toBe(3);
});
