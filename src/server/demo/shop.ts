import { randomBytes, randomInt } from 'node:crypto'
import { prisma } from '../db'
import { DomainError } from '../errors'
import { buildDemoData } from './build'

const HOUR_MS = 3600_000
const SHOPS_PER_IP_PER_HOUR = 5
const INACTIVE_MS = 24 * HOUR_MS
const TOUCH_INTERVAL_MS = 10 * 60_000

function mdrPercent(): number {
  const v = Number(process.env.QRIS_MDR_PERCENT ?? '0.7')
  return Number.isFinite(v) ? v : 0.7
}

/** Buat barbershop demo baru berisi data 30 hari. Maksimal 5 per IP per jam (kecuali mode development). */
export async function createDemoShop(i: { now: Date; ipHash: string }): Promise<string> {
  // Di `npm run dev` semua klik datang dari localhost (IP sama), jadi limit dimatikan.
  if (process.env.NODE_ENV !== 'development') {
    const recent = await prisma.shop.count({
      where: { creatorIpHash: i.ipHash, createdAt: { gt: new Date(+i.now - HOUR_MS) } },
    })
    if (recent >= SHOPS_PER_IP_PER_HOUR) throw new DomainError('DEMO_LIMIT')
  }

  const d = buildDemoData(i.now, randomInt(1, 2 ** 31), randomBytes(6).toString('hex'), mdrPercent())
  await prisma.$transaction([
    prisma.shop.create({ data: { ...d.shop, creatorIpHash: i.ipHash } }),
    prisma.barber.createMany({ data: d.barberRows }),
    prisma.service.createMany({ data: d.services }),
    prisma.customer.createMany({ data: d.customers }),
    prisma.periodClose.createMany({ data: d.periodCloses }),
    prisma.transaction.createMany({ data: d.transactions }),
    prisma.transactionLine.createMany({ data: d.lines }),
    prisma.checkIn.createMany({ data: d.checkIns }),
    prisma.ledgerEntry.createMany({ data: d.ledger }),
    prisma.periodCloseLine.createMany({ data: d.periodCloseLines }),
  ])
  return d.shop.id
}

/** Perbarui lastActiveAt paling sering sekali per 10 menit. */
export async function touchShop(shopId: string, now: Date): Promise<void> {
  await prisma.shop.updateMany({
    where: { id: shopId, lastActiveAt: { lt: new Date(+now - TOUCH_INTERVAL_MS) } },
    data: { lastActiveAt: now },
  })
}

export async function cleanupInactiveShops(now: Date): Promise<number> {
  const { count } = await prisma.shop.deleteMany({ where: { lastActiveAt: { lt: new Date(+now - INACTIVE_MS) } } })
  return count
}

/** Shop untuk sesi: pakai yang ada kalau masih hidup, kalau tidak (belum ada / sudah dihapus cleanup) buat baru. */
export async function resolveShopForSession(session: { shopId?: string }, ipHash: string, now: Date): Promise<string> {
  if (session.shopId) {
    const shop = await prisma.shop.findUnique({ where: { id: session.shopId }, select: { id: true } })
    if (shop) {
      await touchShop(shop.id, now)
      return shop.id
    }
  }
  return createDemoShop({ now, ipHash })
}
