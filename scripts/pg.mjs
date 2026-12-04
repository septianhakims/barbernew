// Postgres lokal tanpa Docker (embedded-postgres). Dipakai `npm run db` dan globalSetup tes integrasi.
import EmbeddedPostgres from 'embedded-postgres'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

export const PG_PORT = 5432
const DATA_DIR = path.resolve('.pgdata')

function isListening(port) {
  return new Promise((resolve) => {
    const s = net.connect(port, '127.0.0.1')
    s.once('connect', () => (s.destroy(), resolve(true)))
    s.once('error', () => resolve(false))
  })
}

/** Pastikan Postgres jalan di PG_PORT dengan DB `barber` dan `barber_test`. Return fungsi stop (null kalau sudah jalan sebelumnya). */
export async function ensurePostgres() {
  if (await isListening(PG_PORT)) return null
  const pg = new EmbeddedPostgres({
    databaseDir: DATA_DIR,
    user: 'postgres',
    password: 'postgres',
    port: PG_PORT,
    persistent: true,
    onLog: () => {},
  })
  if (!fs.existsSync(path.join(DATA_DIR, 'PG_VERSION'))) await pg.initialise()
  await pg.start()
  const client = pg.getPgClient()
  await client.connect()
  const { rows } = await client.query('SELECT datname FROM pg_database')
  await client.end()
  for (const db of ['barber', 'barber_test'])
    if (!rows.some((r) => r.datname === db)) await pg.createDatabase(db)
  return () => pg.stop()
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const stop = await ensurePostgres()
  if (!stop) {
    console.log(`Postgres sudah jalan di port ${PG_PORT}`)
  } else {
    console.log(`Postgres jalan di port ${PG_PORT} (Ctrl+C untuk berhenti)`)
    const shutdown = async () => (await stop(), process.exit(0))
    process.on('SIGINT', shutdown)
    process.on('SIGTERM', shutdown)
    setInterval(() => {}, 1 << 30)
  }
}
