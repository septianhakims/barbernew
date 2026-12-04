import { expect, it, vi } from 'vitest'
import { getStampStatus } from '@/server/checkins'
import { prisma } from '@/server/db'
import { cleanupInactiveShops, createDemoShop, resolveShopForSession, touchShop } from '@/server/demo/shop'
import { DomainError } from '@/server/errors'
import { getDashboardGapsForTest } from '../helpers/gaps'

it('createDemoShop < 2 detik', async () => {
  const t0 = performance.now()
  const shopId = await createDemoShop({ now: new Date(), ipHash: 'a' })
  expect(performance.now() - t0).toBeLessThan(2000)
  expect(await prisma.barber.count({ where: { shopId } })).toBe(3)
  expect(await prisma.transaction.count({ where: { shopId } })).toBeGreaterThan(400)
})

it('dua shop demo bisa dibuat berdampingan (id tidak bentrok)', async () => {
  const now = new Date()
  const a = await createDemoShop({ now, ipHash: 'a' })
  const b = await createDemoShop({ now, ipHash: 'a' })
  expect(a).not.toBe(b)
})

it('pelanggan langganan bisa menukar dan Budi punya selisih hari ini', async () => {
  const now = new Date('2026-12-04T08:00:00Z')
  const shopId = await createDemoShop({ now, ipHash: 'a' })
  expect((await getStampStatus(shopId, '081234567890', now)).canRedeem).toBe(true)
  const gaps = await getDashboardGapsForTest(shopId, now)
  expect(gaps.get('Budi')).toBeGreaterThanOrEqual(2)
})

it('shop ke-6 dari IP yang sama dalam 1 jam → DEMO_LIMIT', async () => {
  const now = new Date('2026-12-04T08:00:00Z')
  for (let i = 0; i < 5; i++) await createDemoShop({ now: new Date(+now + i * 60e3), ipHash: 'ip-x' })
  await expect(createDemoShop({ now: new Date(+now + 10 * 60e3), ipHash: 'ip-x' })).rejects.toMatchObject({ code: 'DEMO_LIMIT' })
  await expect(createDemoShop({ now: new Date(+now + 10 * 60e3), ipHash: 'ip-x' })).rejects.toBeInstanceOf(DomainError)
  expect(await createDemoShop({ now: new Date(+now + 10 * 60e3), ipHash: 'ip-y' })).toBeTruthy()
  expect(await createDemoShop({ now: new Date(+now + 61 * 60e3), ipHash: 'ip-x' })).toBeTruthy()
})

it('cleanup menghapus shop tidak aktif > 24 jam saja', async () => {
  const now = new Date('2026-12-04T08:00:00Z')
  const old = await prisma.shop.create({ data: { name: 'lama', creatorIpHash: 'x', lastActiveAt: new Date(+now - 25 * 3600e3) } })
  const fresh = await prisma.shop.create({ data: { name: 'baru', creatorIpHash: 'x', lastActiveAt: new Date(+now - 23 * 3600e3) } })
  expect(await cleanupInactiveShops(now)).toBe(1)
  expect(await prisma.shop.findUnique({ where: { id: old.id } })).toBeNull()
  expect(await prisma.shop.findUnique({ where: { id: fresh.id } })).not.toBeNull()
})

it('touchShop memperbarui lastActiveAt paling sering 10 menit sekali', async () => {
  const t = new Date('2026-12-04T08:00:00Z')
  const s = await prisma.shop.create({ data: { name: 'x', creatorIpHash: 'x', lastActiveAt: t } })
  await touchShop(s.id, new Date(+t + 5 * 60e3))
  expect((await prisma.shop.findUniqueOrThrow({ where: { id: s.id } })).lastActiveAt).toEqual(t)
  await touchShop(s.id, new Date(+t + 11 * 60e3))
  expect((await prisma.shop.findUniqueOrThrow({ where: { id: s.id } })).lastActiveAt).toEqual(new Date(+t + 11 * 60e3))
})

it('sesi dengan shopId yang sudah dihapus → membuat shop baru', async () => {
  const now = new Date()
  const first = await resolveShopForSession({}, 'ip', now)
  expect(await resolveShopForSession({ shopId: first }, 'ip', now)).toBe(first)
  await prisma.shop.delete({ where: { id: first } })
  const second = await resolveShopForSession({ shopId: first }, 'ip', now)
  expect(second).not.toBe(first)
  expect(await prisma.shop.findUnique({ where: { id: second } })).not.toBeNull()
})

it('mode development (npm run dev) tidak dibatasi 5 demo/IP/jam', async () => {
  vi.stubEnv('NODE_ENV', 'development')
  try {
    const now = new Date('2026-12-04T08:00:00Z')
    for (let i = 0; i < 6; i++) await createDemoShop({ now: new Date(+now + i * 60e3), ipHash: 'ip-dev' })
    expect(await prisma.shop.count({ where: { creatorIpHash: 'ip-dev' } })).toBe(6)
  } finally {
    vi.unstubAllEnvs()
  }
})
