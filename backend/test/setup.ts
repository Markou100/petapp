import { Pool } from 'pg';

const testDatabaseUrl = process.env.TEST_DATABASE_URL || 'postgresql://localhost:54329/petapp_test';

process.env.DATABASE_URL = testDatabaseUrl;
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-1234';

export const testPool = new Pool({ connectionString: testDatabaseUrl });
