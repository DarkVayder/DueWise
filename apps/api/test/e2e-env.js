// Fixed test configuration. Values are local-only and never used outside the test run.
const port = 54331;
const url = `postgresql://postgres:postgres@127.0.0.1:${port}/postgres?sslmode=disable&connection_limit=1`;
process.env.NODE_ENV = 'test';
process.env.E2E_DB_PORT = String(port);
process.env.DATABASE_URL = url;
process.env.DIRECT_URL = url;
process.env.SUPABASE_URL = 'http://127.0.0.1:54321';
process.env.SUPABASE_JWT_SECRET = 'e2e-only-secret-value-not-used-anywhere-else-123';
process.env.SUPABASE_JWT_AUDIENCE = 'authenticated';
process.env.CORS_ORIGINS = 'http://localhost:3000';
