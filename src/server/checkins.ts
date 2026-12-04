import { normalizePhone, stampBalance } from '@/domain/customer'
import { matchCheckIns } from '@/domain/matching'
import type { Prisma } from '@/generated/prisma/client'
import { prisma } from './db'

const HOUR_MS = 3600_000
const DAY_MS = 24 * HOUR_MS
const CHECKIN_COOLDOWN_MS = 3 * HOUR_MS
const IP_LIMIT_PER_HOUR = 20
const MATCH_LOOKBACK_MS = 60 * DAY_MS

export type StampStatus = {
  totalStamps: number
  verifiedStamps: number
  balance: number
  canRedeem: boolean
  stampsForFree: number
}

export type CheckInResult =
  | { ok: true; status: StampStatus }
  | { ok: false; reason: 'INVALID_PHONE' | 'TOO_SOON' | 'RATE_LIMITED' | 'BARBER_INACTIVE' }

export async function createCheckIn(i: {
  shopId: string
  rawPhone: string
  barberId: string
  ipHash: string
  now: Date
}): Promise<CheckInResult> {
  const phone = normalizePhone(i.rawPhone)
  if (!phone) return { ok: false, reason: 'INVALID_PHONE' }

  const barber = await prisma.barber.findFirst({ where: { id: i.barberId, shopId: i.shopId, active: true } })
  if (!barber) return { ok: false, reason: 'BARBER_INACTIVE' }

  const ipCount = await prisma.checkIn.count({
    where: { shopId: i.shopId, ipHash: i.ipHash, at: { gt: new Date(+i.now - HOUR_MS) } },
  })
  if (ipCount >= IP_LIMIT_PER_HOUR) return { ok: false, reason: 'RATE_LIMITED' }

  const customer = await prisma.customer.upsert({
    where: { shopId_phone: { shopId: i.shopId, phone } },
    create: { shopId: i.shopId, phone },
    update: {},
  })
  const recent = await prisma.checkIn.findFirst({
    where: { customerId: customer.id, at: { gt: new Date(+i.now - CHECKIN_COOLDOWN_MS) } },
  })
  if (recent) return { ok: false, reason: 'TOO_SOON' }

  await prisma.checkIn.create({
    data: { shopId: i.shopId, customerId: customer.id, barberId: i.barberId, at: i.now, ipHash: i.ipHash },
  })
  return { ok: true, status: await getStampStatus(i.shopId, phone, i.now) }
}

/** Id check-in yang punya pasangan transaksi PAID (pencocokan atas semua data shop sejak `since`). */
export async function getVerifiedCheckInIds(
  shopId: string,
  since: Date,
  db: Prisma.TransactionClient = prisma,
): Promise<Set<string>> {
  const [checkIns, txs] = await Promise.all([
    db.checkIn.findMany({ where: { shopId, at: { gte: since } }, select: { id: true, barberId: true, at: true } }),
    db.transaction.findMany({
      where: { shopId, status: 'PAID', createdAt: { gte: new Date(+since - 90 * 60_000) } },
      select: { id: true, barberId: true, createdAt: true, paidAt: true },
    }),
  ])
  const { pairs } = matchCheckIns(
    checkIns,
    txs.map((t) => ({ id: t.id, barberId: t.barberId, at: t.paidAt ?? t.createdAt })),
  )
  return new Set(pairs.keys())
}

export async function getStampStatus(
  shopId: string,
  phone: string,
  now: Date,
  db: Prisma.TransactionClient = prisma,
): Promise<StampStatus> {
  const shop = await db.shop.findUniqueOrThrow({ where: { id: shopId }, select: { stampsForFree: true } })
  const stampsForFree = shop.stampsForFree
  const customer = await db.customer.findUnique({ where: { shopId_phone: { shopId, phone } } })
  if (!customer) return { totalStamps: 0, verifiedStamps: 0, balance: 0, canRedeem: false, stampsForFree }

  const since = new Date(+now - MATCH_LOOKBACK_MS)
  const [own, reserved, verifiedIds] = await Promise.all([
    db.checkIn.findMany({ where: { customerId: customer.id }, select: { id: true } }),
    db.redemption.count({
      where: { customerId: customer.id, OR: [{ usedAt: { not: null } }, { expiresAt: { gt: now } }] },
    }),
    getVerifiedCheckInIds(shopId, since, db),
  ])
  const verifiedStamps = own.filter((c) => verifiedIds.has(c.id)).length
  const totalStamps = Math.max(own.length - reserved * stampsForFree, 0)
  return {
    totalStamps,
    verifiedStamps,
    ...stampBalance({ verified: verifiedStamps, reserved, stampsForFree }),
    stampsForFree,
  }
}
