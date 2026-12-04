import { computeShares, qrisFee } from '@/domain/money'
import type { TxStatus } from '@/domain/transaction'
import type { Prisma } from '@/generated/prisma/client'
import { audit } from './audit'
import { consumeRedemption } from './checkins'
import { prisma } from './db'
import { DomainError } from './errors'
import { appendLedger } from './ledger'
import { getGateway } from './payment'

const QRIS_EXPIRY_MINUTES = 15

function mdrPercent(): number {
  const v = Number(process.env.QRIS_MDR_PERCENT ?? '0.7')
  return Number.isFinite(v) ? v : 0.7
}

export async function createTransaction(i: {
  shopId: string
  barberId: string
  serviceIds: string[]
  paymentMethod: 'QRIS' | 'CASH'
  redeemCode?: string
  now: Date
}): Promise<{ id: string; status: TxStatus; totalRp: number; qrString: string | null }> {
  if (i.serviceIds.length === 0) throw new DomainError('EMPTY')

  return prisma.$transaction(
    async (db) => {
      const barber = await db.barber.findFirst({ where: { id: i.barberId, shopId: i.shopId, active: true } })
      if (!barber) throw new DomainError('BARBER_INACTIVE')

      const services = await db.service.findMany({
        where: { id: { in: [...new Set(i.serviceIds)] }, shopId: i.shopId, active: true },
      })
      const byId = new Map(services.map((s) => [s.id, s]))
      if (i.serviceIds.some((id) => !byId.has(id))) throw new DomainError('INVALID_SERVICE')
      const lines = i.serviceIds.map((id) => {
        const s = byId.get(id)!
        return { serviceId: s.id, name: s.name, priceRp: s.priceRp, isHaircut: s.isHaircut, discountRp: 0 }
      })

      let redemptionId: string | null = null
      let discountRp = 0
      if (i.redeemCode?.trim()) {
        const haircut = lines.find((l) => l.isHaircut)
        if (!haircut) throw new DomainError('NO_HAIRCUT_LINE')
        redemptionId = (await consumeRedemption(db, { shopId: i.shopId, barberId: i.barberId, code: i.redeemCode, now: i.now })).id
        haircut.discountRp = haircut.priceRp
        discountRp = haircut.priceRp
      }

      const shares = computeShares({ lines, discountRp, barberPct: barber.sharePct })
      const paymentMethod = shares.totalRp === 0 ? 'NONE' : i.paymentMethod
      const isQris = paymentMethod === 'QRIS'

      const tx = await db.transaction.create({
        data: {
          shopId: i.shopId,
          barberId: i.barberId,
          status: 'PENDING',
          paymentMethod,
          grossRp: shares.grossRp,
          discountRp,
          totalRp: shares.totalRp,
          barberSharePct: barber.sharePct,
          barberShareRp: shares.barberShareRp,
          ownerShareRp: shares.ownerShareRp,
          feeRp: isQris ? qrisFee(shares.totalRp, mdrPercent()) : 0,
          expiresAt: isQris ? new Date(+i.now + QRIS_EXPIRY_MINUTES * 60_000) : null,
          createdAt: i.now,
          redemptionId,
          lines: {
            create: lines.map((l) => ({
              shopId: i.shopId,
              serviceId: l.serviceId,
              name: l.name,
              priceRp: l.priceRp,
              discountRp: l.discountRp,
            })),
          },
        },
      })

      if (!isQris) {
        await markPaid(db, tx.id, i.now)
        return { id: tx.id, status: 'PAID' as const, totalRp: tx.totalRp, qrString: null }
      }

      // Kalau gateway gagal, seluruh transaksi DB (termasuk pemakaian kode) dibatalkan.
      const { qrString } = await getGateway().createQrisCharge({
        orderId: tx.id,
        amountRp: tx.totalRp,
        expiryMinutes: QRIS_EXPIRY_MINUTES,
      })
      await db.transaction.update({ where: { id: tx.id }, data: { qrString } })
      return { id: tx.id, status: 'PENDING' as const, totalRp: tx.totalRp, qrString }
    },
    { timeout: 20_000 },
  )
}

/** PENDING → PAID (idempoten). Menulis ledger hanya kalau status benar-benar berubah. */
export async function markPaid(db: Prisma.TransactionClient, txId: string, now: Date): Promise<boolean> {
  const { count } = await db.transaction.updateMany({
    where: { id: txId, status: 'PENDING' },
    data: { status: 'PAID', paidAt: now },
  })
  if (count === 0) return false
  const tx = await db.transaction.findUniqueOrThrow({ where: { id: txId } })
  await appendLedger(db, [
    { shopId: tx.shopId, barberId: tx.barberId, account: 'SHARE', kind: 'TX_SHARE', amountRp: tx.barberShareRp, effectiveAt: now, transactionId: tx.id },
    ...(tx.paymentMethod === 'CASH'
      ? [{ shopId: tx.shopId, barberId: tx.barberId, account: 'CASH' as const, kind: 'TX_CASH' as const, amountRp: tx.totalRp, effectiveAt: now, transactionId: tx.id }]
      : []),
  ])
  return true
}

export async function voidTransaction(i: { shopId: string; txId: string; reason: string; now: Date }): Promise<void> {
  const reason = i.reason.trim()
  if (!reason) throw new DomainError('REASON_REQUIRED')
  await prisma.$transaction(async (db) => {
    const { count } = await db.transaction.updateMany({
      where: { id: i.txId, shopId: i.shopId, status: 'PAID' },
      data: { status: 'VOIDED', voidReason: reason },
    })
    if (count === 0) throw new DomainError('NOT_PAID')
    const tx = await db.transaction.findUniqueOrThrow({ where: { id: i.txId } })
    await appendLedger(db, [
      { shopId: tx.shopId, barberId: tx.barberId, account: 'SHARE', kind: 'VOID_SHARE', amountRp: -tx.barberShareRp, effectiveAt: i.now, transactionId: tx.id },
      ...(tx.paymentMethod === 'CASH'
        ? [{ shopId: tx.shopId, barberId: tx.barberId, account: 'CASH' as const, kind: 'VOID_CASH' as const, amountRp: -tx.totalRp, effectiveAt: i.now, transactionId: tx.id }]
        : []),
    ])
    await audit(db, { shopId: i.shopId, actor: 'OWNER', action: 'TX_VOID', entityId: tx.id, data: { reason } })
  })
}

/**
 * PENDING → EXPIRED/CANCELLED. Kode penukaran yang terikat dilepas lagi (usedAt = null),
 * karena potongan gratisnya tidak pernah terjadi.
 */
export async function failPending(
  db: Prisma.TransactionClient,
  txId: string,
  status: 'EXPIRED' | 'CANCELLED',
): Promise<boolean> {
  const tx = await db.transaction.findUnique({ where: { id: txId }, select: { redemptionId: true } })
  const { count } = await db.transaction.updateMany({
    where: { id: txId, status: 'PENDING' },
    data: { status, redemptionId: null },
  })
  if (count === 0) return false
  if (tx?.redemptionId) await db.redemption.update({ where: { id: tx.redemptionId }, data: { usedAt: null } })
  return true
}

export async function expireStaleTransactions(shopId: string, now: Date): Promise<number> {
  const stale = await prisma.transaction.findMany({
    where: { shopId, status: 'PENDING', expiresAt: { lte: now } },
    select: { id: true },
  })
  let n = 0
  for (const t of stale) {
    if (await prisma.$transaction((db) => failPending(db, t.id, 'EXPIRED'))) n++
  }
  return n
}
