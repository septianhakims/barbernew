import { dailyGap } from '@/domain/matching'
import { wibDayKey } from '@/domain/time'
import { prisma } from '@/server/db'

/** Selisih hari ini per nama barber, langsung dari DB (sebelum reports.ts ada). */
export async function getDashboardGapsForTest(shopId: string, now: Date) {
  const [barbers, checkIns, txs] = await Promise.all([
    prisma.barber.findMany({ where: { shopId } }),
    prisma.checkIn.findMany({ where: { shopId } }),
    prisma.transaction.findMany({ where: { shopId, status: 'PAID' } }),
  ])
  const gaps = dailyGap(checkIns, txs.map((t) => ({ id: t.id, barberId: t.barberId, at: t.paidAt ?? t.createdAt })), wibDayKey(now))
  return new Map(gaps.map((g) => [barbers.find((b) => b.id === g.barberId)!.name, g.gap]))
}
