import fs from 'fs';
import os from 'os';
import path from 'path';
import { Pool, types } from 'pg';

// Same rule as the application: calendar dates stay as text.
types.setTypeParser(types.builtins.DATE, (value) => value);

const testDatabaseUrl = process.env.TEST_DATABASE_URL || 'postgresql://localhost:54329/petapp_test';

process.env.DATABASE_URL = testDatabaseUrl;
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-1234';
process.env.CORS_ORIGINS = 'http://localhost:5173';
// Uploads made by tests go to a throwaway folder, never the real one.
process.env.UPLOADS_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'petapp-test-uploads-'));
process.env.GOOGLE_CLIENT_IDS = 'test-google-client';
process.env.APPLE_CLIENT_IDS = 'gr.petapp.test';

export const testPool = new Pool({ connectionString: testDatabaseUrl });

// Empties the test database and rebuilds it from the migrations.
export async function resetDatabase(): Promise<void> {
  const { migrate } = await import('../src/db/migrate');
  await testPool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate(testPool);
}

// Limits count in memory during tests; start each test with a clean count.
beforeEach(async () => {
  const { resetRateLimits } = await import('../src/middleware/rateLimit');
  await resetRateLimits();
});
