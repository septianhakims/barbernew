import { execSync } from 'node:child_process'
import './load-env-test'
// @ts-expect-error modul .mjs tanpa deklarasi tipe
import { ensurePostgres } from '../../scripts/pg.mjs'

// Sekali per run: pastikan Postgres jalan, lalu sinkronkan skema DB tes (tanpa reset; data dibersihkan TRUNCATE per tes).
export default async function setup() {
  const stop: (() => Promise<void>) | null = await ensurePostgres()
  execSync('npx prisma db push', { stdio: 'pipe', env: process.env })
  return async () => {
    if (stop) await stop()
  }
}
