// Starts the backend half of the browser-test stack:
//   in-memory Postgres (PGlite) → migrations → mock Supabase Auth → Duewise API (built dist).
// Playwright starts this as a web server and waits for the API health check.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startMockAuth } from './mock-auth.mjs';
import { E2E } from './env.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const apiDir = join(here, '..', '..', 'api');
const require = createRequire(join(apiDir, 'package.json'));
const load = (name) => import(pathToFileURL(require.resolve(name)).href);
const { PGlite } = await load('@electric-sql/pglite');
const { PGLiteSocketServer } = await load('@electric-sql/pglite-socket');

const db = await PGlite.create();
const dbServer = new PGLiteSocketServer({ db, port: E2E.dbPort, host: '127.0.0.1' });
await dbServer.start();

const apiEnv = {
  ...process.env,
  NODE_ENV: 'test',
  PORT: String(E2E.apiPort),
  DATABASE_URL: E2E.databaseUrl,
  DIRECT_URL: E2E.databaseUrl,
  SUPABASE_URL: E2E.authUrl,
  SUPABASE_JWT_SECRET: E2E.jwtSecret,
  CORS_ORIGINS: E2E.webUrl,
  OXYLABS_LIVE_ENABLED: 'false',
  OXYLABS_WEB_API_KEY: '',
  RESEARCH_WORKER_POLL_MS: '300',
};

const run = (cmd, args, opts) =>
  new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      stdio: 'inherit',
      shell: process.platform === 'win32',
      ...opts,
    });
    child.on('exit', (code) =>
      code === 0 ? resolve() : reject(new Error(`${cmd} exited with ${code}`)),
    );
  });

await run('npx', ['prisma', 'migrate', 'deploy'], { cwd: apiDir, env: apiEnv });
const auth = await startMockAuth({
  port: E2E.authPort,
  secret: E2E.jwtSecret,
  issuerBase: E2E.authUrl,
});
const api = spawn(process.execPath, ['dist/main.js'], {
  cwd: apiDir,
  env: apiEnv,
  stdio: 'inherit',
});

const shutdown = async () => {
  api.kill();
  auth.close();
  await dbServer.stop();
  await db.close();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
api.on('exit', (code) => {
  console.error(`API exited with ${code}`);
  process.exit(code ?? 1);
});
