import './load-env-test'
import { afterAll, beforeEach } from 'vitest'
import { prisma } from '@/server/db'

beforeEach(async () => {
  const rows = await prisma.$queryRawUnsafe<{ tablename: string }[]>(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`,
  )
  if (rows.length) {
    await prisma.$executeRawUnsafe(
      `TRUNCATE ${rows.map((r) => `"${r.tablename}"`).join(', ')} CASCADE`,
    )
  }
})

afterAll(async () => {
  await prisma.$disconnect()
})
