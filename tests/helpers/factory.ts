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
