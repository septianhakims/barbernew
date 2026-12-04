import { generateRedeemCode, normalizePhone, stampBalance } from '@/domain/customer'
import { matchCheckIns } from '@/domain/matching'
import type { Prisma } from '@/generated/prisma/client'
import { prisma } from './db'
import { DomainError } from './errors'

const HOUR_MS = 3600_000
const CHECKIN_COOLDOWN_MS = 3 * HOUR_MS
const IP_LIMIT_PER_HOUR = 20
const MATCH_WINDOW_MS = 90 * 60_000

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

  // Stempel dihitung sejak penukaran terakhir yang terpakai (bukan jendela bergulir), supaya pelanggan
  // yang datang tiap 3–4 minggu tetap bisa mencapai stempelsForFree.
  const lastUsed = await db.redemption.findFirst({
    where: { customerId: customer.id, usedAt: { not: null } },
    orderBy: { usedAt: 'desc' },
    select: { usedAt: true },
  })
  const anchor = lastUsed?.usedAt ?? null
  const [own, reserved] = await Promise.all([
    db.checkIn.findMany({
      where: { customerId: customer.id, ...(anchor ? { at: { gt: anchor } } : {}) },
      select: { id: true, at: true },
      orderBy: { at: 'asc' },
    }),
    db.redemption.count({ where: { customerId: customer.id, usedAt: null, expiresAt: { gt: now } } }),
  ])
  const verifiedIds = own.length
    ? await getVerifiedCheckInIds(shopId, new Date(+own[0].at - MATCH_WINDOW_MS), db)
    : new Set<string>()
  const verifiedStamps = own.filter((c) => verifiedIds.has(c.id)).length
  const totalStamps = Math.max(own.length - reserved * stampsForFree, 0)
  return {
    totalStamps,
    verifiedStamps,
    ...stampBalance({ verified: verifiedStamps, reserved, stampsForFree }),
    stampsForFree,
  }
}

const REDEEM_TTL_MS = 3 * HOUR_MS

export async function requestRedemption(i: {
  shopId: string
  rawPhone: string
  barberId: string
  now: Date
}): Promise<{ ok: true; code: string; expiresAt: Date } | { ok: false; reason: 'INVALID_PHONE' | 'NOT_ENOUGH_STAMPS' }> {
  const phone = normalizePhone(i.rawPhone)
  if (!phone) return { ok: false, reason: 'INVALID_PHONE' }
  const customer = await prisma.customer.findUnique({ where: { shopId_phone: { shopId: i.shopId, phone } } })
  if (!customer) return { ok: false, reason: 'NOT_ENOUGH_STAMPS' }

  const active = await prisma.redemption.findFirst({
    where: { customerId: customer.id, usedAt: null, expiresAt: { gt: i.now } },
    orderBy: { createdAt: 'desc' },
  })
  if (active) return { ok: true, code: active.code, expiresAt: active.expiresAt }

  const status = await getStampStatus(i.shopId, phone, i.now)
  if (!status.canRedeem) return { ok: false, reason: 'NOT_ENOUGH_STAMPS' }

  // Kode unik di antara penukaran aktif shop.
  let code = generateRedeemCode()
  for (let tries = 0; tries < 20; tries++) {
    const clash = await prisma.redemption.findFirst({
      where: { shopId: i.shopId, code, usedAt: null, expiresAt: { gt: i.now } },
    })
    if (!clash) break
    code = generateRedeemCode()
  }
  const r = await prisma.redemption.create({
    data: {
      shopId: i.shopId,
      customerId: customer.id,
      barberId: i.barberId,
      code,
      createdAt: i.now,
      expiresAt: new Date(+i.now + REDEEM_TTL_MS),
    },
  })
  return { ok: true, code: r.code, expiresAt: r.expiresAt }
}

/** Pakai kode penukaran. Lempar DomainError INVALID_CODE | EXPIRED | USED | WRONG_BARBER. */
export async function consumeRedemption(
  db: Prisma.TransactionClient,
  i: { shopId: string; barberId: string; code: string; now: Date },
): Promise<{ id: string }> {
  const candidates = await db.redemption.findMany({
    where: { shopId: i.shopId, code: i.code.trim() },
    orderBy: { createdAt: 'desc' },
  })
  const r = candidates.find((c) => c.usedAt === null && c.expiresAt > i.now) ?? candidates[0]
  if (!r) throw new DomainError('INVALID_CODE')
  if (r.usedAt) throw new DomainError('USED')
  if (r.expiresAt <= i.now) throw new DomainError('EXPIRED')
  if (r.barberId !== i.barberId) throw new DomainError('WRONG_BARBER')
  const { count } = await db.redemption.updateMany({ where: { id: r.id, usedAt: null }, data: { usedAt: i.now } })
  if (count === 0) throw new DomainError('USED')
  return { id: r.id }
}
