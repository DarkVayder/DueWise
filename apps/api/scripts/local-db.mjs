// Starts an in-process Postgres (PGlite) on a local TCP port so the API and its
// end-to-end tests can run without Docker or a Supabase project.
//
//   node scripts/local-db.mjs                 -> persistent data in .pglite/, port 54329
//   node scripts/local-db.mjs --memory 54330  -> throwaway in-memory database
//
// PGlite accepts one connection at a time, so use `connection_limit=1` in DATABASE_URL.
// This is a development convenience only; production uses Supabase Postgres.
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';

const args = process.argv.slice(2);
const memory = args.includes('--memory');
const port = Number(args.find((a) => /^\d+$/.test(a)) ?? 54329);

const db = await PGlite.create(memory ? undefined : './.pglite');
const server = new PGLiteSocketServer({ db, port, host: '127.0.0.1' });
await server.start();
console.log(`PGlite listening on postgresql://postgres:postgres@127.0.0.1:${port}/postgres`);

const stop = async () => {
  await server.stop();
  await db.close();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
