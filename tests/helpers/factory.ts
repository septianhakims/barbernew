import { prisma } from '@/server/db'

/** Shop dengan N barber (40%, aktif), layanan Potong rambut 50000 (haircut) dan Cukur jenggot 25000. */
export async function makeShop(opts: { barbers?: number } = {}) {
  const shop = await prisma.shop.create({ data: { name: 'Shop Tes', creatorIpHash: 'test' } })
  const barberIds: string[] = []
  for (let i = 0; i < (opts.barbers ?? 1); i++) {
    const b = await prisma.barber.create({ data: { shopId: shop.id, name: `Barber ${i + 1}`, sharePct: 40 } })
    barberIds.push(b.id)
  }
  const potong = await prisma.service.create({
    data: { shopId: shop.id, name: 'Potong rambut', priceRp: 50000, isHaircut: true },
  })
  const jenggot = await prisma.service.create({
    data: { shopId: shop.id, name: 'Cukur jenggot', priceRp: 25000 },
  })
  return { shopId: shop.id, barberIds, potongId: potong.id, jenggotId: jenggot.id }
}

/** Transaksi PAID tunai langsung via prisma (tanpa ledger), untuk tes pencocokan. */
export async function insertPaidTx(i: { shopId: string; barberId: string; at: Date; totalRp?: number }) {
  const totalRp = i.totalRp ?? 50000
  return prisma.transaction.create({
    data: {
      shopId: i.shopId,
      barberId: i.barberId,
      status: 'PAID',
      paymentMethod: 'CASH',
      grossRp: totalRp,
      discountRp: 0,
      totalRp,
      barberSharePct: 40,
      barberShareRp: Math.floor(totalRp * 0.4),
      ownerShareRp: totalRp - Math.floor(totalRp * 0.4),
      createdAt: i.at,
      paidAt: i.at,
    },
  })
}
