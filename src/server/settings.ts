import { audit } from './audit'
import { prisma } from './db'
import { DomainError } from './errors'

export async function updateBarber(
  shopId: string,
  barberId: string,
  patch: { name?: string; sharePct?: number; active?: boolean },
): Promise<void> {
  if (patch.sharePct !== undefined && (!Number.isInteger(patch.sharePct) || patch.sharePct < 0 || patch.sharePct > 100)) {
    throw new DomainError('INVALID_PCT')
  }
  const name = patch.name?.trim()
  await prisma.$transaction(async (db) => {
    const { count } = await db.barber.updateMany({
      where: { id: barberId, shopId },
      data: { ...(name ? { name } : {}), sharePct: patch.sharePct, active: patch.active },
    })
    if (count === 0) throw new DomainError('NOT_FOUND')
    await audit(db, { shopId, actor: 'OWNER', action: 'BARBER_UPDATE', entityId: barberId, data: patch })
  })
}

export async function upsertService(
  shopId: string,
  s: { id?: string; name: string; priceRp: number; isHaircut: boolean; active: boolean },
): Promise<string> {
  if (!Number.isInteger(s.priceRp) || s.priceRp <= 0) throw new DomainError('INVALID_PRICE')
  const name = s.name.trim()
  if (!name) throw new DomainError('INVALID_NAME')
  return prisma.$transaction(async (db) => {
    let id = s.id
    if (id) {
      const { count } = await db.service.updateMany({
        where: { id, shopId },
        data: { name, priceRp: s.priceRp, isHaircut: s.isHaircut, active: s.active },
      })
      if (count === 0) throw new DomainError('NOT_FOUND')
    } else {
      id = (await db.service.create({ data: { shopId, name, priceRp: s.priceRp, isHaircut: s.isHaircut, active: s.active } })).id
    }
    await audit(db, { shopId, actor: 'OWNER', action: 'SERVICE_UPSERT', entityId: id, data: { ...s, name } })
    return id
  })
}

export async function updateStampsForFree(shopId: string, n: number): Promise<void> {
  if (!Number.isInteger(n) || n < 1 || n > 50) throw new DomainError('INVALID_STAMPS')
  await prisma.$transaction(async (db) => {
    await db.shop.update({ where: { id: shopId }, data: { stampsForFree: n } })
    await audit(db, { shopId, actor: 'OWNER', action: 'STAMPS_UPDATE', entityId: shopId, data: { stampsForFree: n } })
  })
}
