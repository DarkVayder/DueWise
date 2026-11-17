import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';

const require = createRequire(import.meta.url);

/** Runs a command without blocking the event loop (the in-process database must keep serving). */
function run(command, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, { cwd, env: process.env, shell: true, stdio: 'inherit' });
    child.on('error', reject);
    child.on('exit', (code) =>
      code === 0 ? resolve() : reject(new Error(`${command} exited with ${code}`)),
    );
  });
}

export default async function globalSetup() {
  require('./e2e-env.js');
  const db = await PGlite.create();
  const server = new PGLiteSocketServer({
    db,
    port: Number(process.env.E2E_DB_PORT),
    host: '127.0.0.1',
  });
  await server.start();
  globalThis.__E2E_DB__ = { db, server };
  await run('npx prisma migrate deploy', fileURLToPath(new URL('..', import.meta.url)));
}
