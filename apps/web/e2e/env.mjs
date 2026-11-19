// Fixed, test-only configuration for the browser test stack. Nothing here is a real secret.
const dbPort = 54360;
export const E2E = {
  dbPort,
  apiPort: 4100,
  authPort: 54399,
  webPort: 3100,
  databaseUrl: `postgresql://postgres:postgres@127.0.0.1:${dbPort}/postgres?sslmode=disable&connection_limit=1`,
  authUrl: 'http://127.0.0.1:54399',
  apiUrl: 'http://127.0.0.1:4100',
  webUrl: 'http://127.0.0.1:3100',
  jwtSecret: 'browser-e2e-only-secret-not-used-anywhere-else-0123456789',
};
