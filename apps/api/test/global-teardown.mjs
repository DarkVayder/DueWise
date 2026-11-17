export default async function globalTeardown() {
  const handle = globalThis.__E2E_DB__;
  if (!handle) return;
  await handle.server.stop();
  await handle.db.close();
}
