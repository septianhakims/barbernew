import { prisma } from './db'

export async function listOwnerTransactions(shopId: string, f: { from: Date; to: Date; barberId?: string }) {
  const txs = await prisma.transaction.findMany({
    where: { shopId, createdAt: { gte: f.from, lt: f.to }, ...(f.barberId ? { barberId: f.barberId } : {}) },
    orderBy: { createdAt: 'desc' },
    take: 500,
    include: { lines: { select: { name: true } }, barber: { select: { name: true } } },
  })
  return txs.map((t) => ({
    id: t.id,
    createdAt: t.createdAt,
    barberName: t.barber.name,
    services: t.lines.map((l) => l.name).join(', '),
    paymentMethod: t.paymentMethod,
    status: t.status,
    totalRp: t.totalRp,
    discountRp: t.discountRp,
    barberShareRp: t.barberShareRp,
    voidReason: t.voidReason,
  }))
}

export async function listCashDeposits(shopId: string, take = 30) {
  const rows = await prisma.ledgerEntry.findMany({
    where: { shopId, kind: 'CASH_DEPOSIT' },
    orderBy: { effectiveAt: 'desc' },
    take,
    include: { barber: { select: { name: true } } },
  })
  return rows.map((r) => ({ id: r.id, at: r.effectiveAt, barberName: r.barber.name, amountRp: -r.amountRp }))
}

export async function getOwnerSettings(shopId: string) {
  const [shop, barbers, services] = await Promise.all([
    prisma.shop.findUniqueOrThrow({ where: { id: shopId }, select: { stampsForFree: true } }),
    prisma.barber.findMany({ where: { shopId }, orderBy: { name: 'asc' } }),
    prisma.service.findMany({ where: { shopId }, orderBy: [{ isHaircut: 'desc' }, { priceRp: 'asc' }] }),
  ])
  return { stampsForFree: shop.stampsForFree, barbers, services }
}
