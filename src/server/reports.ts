import { maskPhone } from '@/domain/customer'
import { dailyGap, matchCheckIns } from '@/domain/matching'
import { wibDayKey, wibDayRange } from '@/domain/time'
import { prisma } from './db'
import { getBalances } from './ledger'

const WINDOW_MS = 90 * 60_000

/** Waktu acuan transaksi untuk pencocokan & hitungan harian: saat lunas. */
const txAt = (t: { paidAt: Date | null; createdAt: Date }) => t.paidAt ?? t.createdAt

async function paidTxRefs(shopId: string, from: Date, to: Date) {
  const txs = await prisma.transaction.findMany({
    where: { shopId, status: 'PAID', paidAt: { gte: from, lt: to } },
    select: { id: true, barberId: true, paidAt: true, createdAt: true },
  })
  return txs.map((t) => ({ id: t.id, barberId: t.barberId, at: txAt(t) }))
}

export async function getDashboard(shopId: string, now: Date) {
  const dayKey = wibDayKey(now)
  const day = wibDayRange(dayKey)
  const [barbers, checkIns, txRefs, paidToday, balances, late] = await Promise.all([
    prisma.barber.findMany({ where: { shopId }, orderBy: { name: 'asc' }, select: { id: true, name: true, active: true } }),
    prisma.checkIn.findMany({ where: { shopId, at: { gte: day.start, lt: day.end } }, select: { id: true, barberId: true, at: true } }),
    paidTxRefs(shopId, day.start, day.end),
    prisma.transaction.findMany({
      where: { shopId, status: 'PAID', paidAt: { gte: day.start, lt: day.end } },
      select: { paymentMethod: true, totalRp: true, discountRp: true, feeRp: true },
    }),
    getBalances(shopId, new Date(+now + 1)),
    prisma.auditLog.findMany({
      where: { shopId, action: 'LATE_SETTLEMENT', at: { gte: new Date(+now - 7 * 24 * 3600_000) } },
      orderBy: { at: 'desc' },
    }),
  ])

  const gapByBarber = new Map(dailyGap(checkIns, txRefs, dayKey).map((g) => [g.barberId, g]))
  const gaps = barbers
    .filter((b) => b.active || gapByBarber.has(b.id))
    .map((b) => {
      const g = gapByBarber.get(b.id)
      return { barberId: b.id, name: b.name, checkIns: g?.checkIns ?? 0, transactions: g?.transactions ?? 0, gap: g?.gap ?? 0 }
    })

  const revenue = { qrisRp: 0, cashRp: 0, promoRp: 0, feeRp: 0 }
  for (const t of paidToday) {
    if (t.paymentMethod === 'QRIS') revenue.qrisRp += t.totalRp
    if (t.paymentMethod === 'CASH') revenue.cashRp += t.totalRp
    revenue.promoRp += t.discountRp
    revenue.feeRp += t.feeRp
  }

  const cashHeld = barbers.map((b) => ({ barberId: b.id, name: b.name, rp: balances.get(b.id)?.cashRp ?? 0 }))
  const lateSettlements = late.map((l) => ({
    txId: l.entityId,
    totalRp: Number((l.data as { totalRp?: number } | null)?.totalRp ?? 0),
    at: l.at,
  }))
  return { dayKey, gaps, revenue, cashHeld, lateSettlements }
}

/** Check-in hari itu (WIB) yang tidak punya pasangan transaksi PAID dalam ±90 menit. */
export async function getUnmatchedCheckIns(shopId: string, dayKey: string) {
  const day = wibDayRange(dayKey)
  const from = new Date(+day.start - WINDOW_MS)
  const to = new Date(+day.end + WINDOW_MS)
  const [checkIns, txRefs] = await Promise.all([
    prisma.checkIn.findMany({
      where: { shopId, at: { gte: from, lt: to } },
      orderBy: { at: 'asc' },
      include: { barber: { select: { name: true } }, customer: { select: { phone: true } } },
    }),
    paidTxRefs(shopId, new Date(+from - WINDOW_MS), new Date(+to + WINDOW_MS)),
  ])
  const { unmatchedCheckInIds } = matchCheckIns(checkIns, txRefs)
  const unmatched = new Set(unmatchedCheckInIds)
  return checkIns
    .filter((c) => unmatched.has(c.id) && c.at >= day.start && c.at < day.end)
    .map((c) => ({ id: c.id, at: c.at, barberName: c.barber.name, phoneMasked: maskPhone(c.customer.phone) }))
}
