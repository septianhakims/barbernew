import { wibDayKey, wibDayRange } from '@/domain/time'
import { prisma } from './db'
import { getBalances } from './ledger'

export type BarberTxRow = {
  id: string
  createdAt: Date
  services: string
  paymentMethod: 'QRIS' | 'CASH' | 'NONE'
  status: 'PENDING' | 'PAID' | 'EXPIRED' | 'CANCELLED' | 'VOIDED'
  totalRp: number
}

/** Ringkasan layar utama barber: saldo SHARE & CASH, jumlah potongan PAID hari ini (WIB), transaksi hari ini. */
export async function getBarberHome(shopId: string, barberId: string, now: Date) {
  const day = wibDayRange(wibDayKey(now))
  const [barber, balances, txs] = await Promise.all([
    prisma.barber.findFirstOrThrow({ where: { id: barberId, shopId }, select: { name: true } }),
    getBalances(shopId, new Date(+now + 1)),
    prisma.transaction.findMany({
      where: { shopId, barberId, createdAt: { gte: day.start, lt: day.end } },
      orderBy: { createdAt: 'desc' },
      include: { lines: { select: { name: true } } },
    }),
  ])
  const bal = balances.get(barberId) ?? { shareRp: 0, cashRp: 0 }
  const today: BarberTxRow[] = txs.map((t) => ({
    id: t.id,
    createdAt: t.createdAt,
    services: t.lines.map((l) => l.name).join(', '),
    paymentMethod: t.paymentMethod,
    status: t.status,
    totalRp: t.totalRp,
  }))
  return {
    name: barber.name,
    shareRp: bal.shareRp,
    cashRp: bal.cashRp,
    todayCount: txs.filter((t) => t.status === 'PAID').length,
    today,
  }
}

export async function getBarberTransaction(shopId: string, barberId: string, txId: string) {
  return prisma.transaction.findFirst({
    where: { id: txId, shopId, barberId },
    include: { lines: { select: { name: true, priceRp: true, discountRp: true } } },
  })
}

export async function listActiveServices(shopId: string) {
  return prisma.service.findMany({
    where: { shopId, active: true },
    orderBy: [{ isHaircut: 'desc' }, { priceRp: 'asc' }],
    select: { id: true, name: true, priceRp: true, isHaircut: true },
  })
}

export async function listActiveBarbers(shopId: string) {
  return prisma.barber.findMany({
    where: { shopId, active: true },
    orderBy: { name: 'asc' },
    select: { id: true, name: true, photoUrl: true },
  })
}
