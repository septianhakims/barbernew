import { expect, it } from 'vitest'
import { prisma } from '@/server/db'
import { DomainError } from '@/server/errors'
import { getBalances } from '@/server/ledger'
import {
  createTransaction,
  expireStaleTransactions,
  markPaid,
  voidTransaction,
} from '@/server/transactions'
import { makeShop } from '../helpers/factory'

const now = new Date('2026-12-04T03:00:00Z')
const after = (ms = 1) => new Date(+now + ms)

async function code(p: Promise<unknown>) {
  try {
    await p
  } catch (e) {
    if (e instanceof DomainError) return e.code
    throw e
  }
  return 'NO_ERROR'
}

it('tunai: PAID, ledger share 20000 & cash 50000', async () => {
  const { shopId, barberIds: [b], potongId } = await makeShop()
  const t = await createTransaction({ shopId, barberId: b, serviceIds: [potongId], paymentMethod: 'CASH', now })
  expect(t).toMatchObject({ status: 'PAID', totalRp: 50000, qrString: null })
  expect((await getBalances(shopId, after())).get(b)).toEqual({ shareRp: 20000, cashRp: 50000 })
  const row = await prisma.transaction.findUniqueOrThrow({ where: { id: t.id }, include: { lines: true } })
  expect(row).toMatchObject({ barberSharePct: 40, barberShareRp: 20000, ownerShareRp: 30000, feeRp: 0, paidAt: now })
  expect(row.lines).toHaveLength(1)
})

it('QRIS: PENDING, punya qrString, kedaluwarsa 15 menit, belum ada ledger', async () => {
  const { shopId, barberIds: [b], potongId } = await makeShop()
  const t = await createTransaction({ shopId, barberId: b, serviceIds: [potongId], paymentMethod: 'QRIS', now })
  expect(t.status).toBe('PENDING')
  expect(t.qrString).toBe(`DEMO-QRIS-${t.id}`)
  const row = await prisma.transaction.findUniqueOrThrow({ where: { id: t.id } })
  expect(row.expiresAt).toEqual(after(15 * 60e3))
  expect(row.feeRp).toBe(350)
  expect(await prisma.ledgerEntry.count({ where: { shopId } })).toBe(0)
})

it('markPaid dua kali hanya menulis ledger sekali', async () => {
  const { shopId, barberIds: [b], potongId } = await makeShop()
  const t = await createTransaction({ shopId, barberId: b, serviceIds: [potongId], paymentMethod: 'QRIS', now })
  expect(await prisma.$transaction((tx) => markPaid(tx, t.id, after(60e3)))).toBe(true)
  expect(await prisma.$transaction((tx) => markPaid(tx, t.id, after(120e3)))).toBe(false)
  expect(await prisma.ledgerEntry.count({ where: { shopId } })).toBe(1)
  expect((await getBalances(shopId, after(3600e3))).get(b)).toEqual({ shareRp: 20000, cashRp: 0 })
})

it('layanan shop lain → INVALID_SERVICE; daftar kosong → EMPTY', async () => {
  const { shopId, barberIds: [b] } = await makeShop()
  const other = await makeShop()
  expect(await code(createTransaction({ shopId, barberId: b, serviceIds: [other.potongId], paymentMethod: 'CASH', now }))).toBe('INVALID_SERVICE')
  expect(await code(createTransaction({ shopId, barberId: b, serviceIds: [], paymentMethod: 'CASH', now }))).toBe('EMPTY')
})

it('layanan nonaktif → INVALID_SERVICE', async () => {
  const { shopId, barberIds: [b], potongId } = await makeShop()
  await prisma.service.update({ where: { id: potongId }, data: { active: false } })
  expect(await code(createTransaction({ shopId, barberId: b, serviceIds: [potongId], paymentMethod: 'CASH', now }))).toBe('INVALID_SERVICE')
})

it('void tunai membalik share & cash; tanpa alasan ditolak', async () => {
  const { shopId, barberIds: [b], potongId } = await makeShop()
  const t = await createTransaction({ shopId, barberId: b, serviceIds: [potongId], paymentMethod: 'CASH', now })
  expect(await code(voidTransaction({ shopId, txId: t.id, reason: '   ', now: after(60e3) }))).toBe('REASON_REQUIRED')
  await voidTransaction({ shopId, txId: t.id, reason: 'Salah input', now: after(60e3) })
  expect((await getBalances(shopId, after(3600e3))).get(b)).toEqual({ shareRp: 0, cashRp: 0 })
  expect(await prisma.transaction.findUniqueOrThrow({ where: { id: t.id } })).toMatchObject({ status: 'VOIDED', voidReason: 'Salah input' })
  expect(await prisma.auditLog.findFirst({ where: { shopId, action: 'TX_VOID', entityId: t.id } })).toMatchObject({ actor: 'OWNER' })
  expect(await code(voidTransaction({ shopId, txId: t.id, reason: 'lagi', now: after(120e3) }))).toBe('NOT_PAID')
})

it('void QRIS hanya membalik share', async () => {
  const { shopId, barberIds: [b], potongId } = await makeShop()
  const t = await createTransaction({ shopId, barberId: b, serviceIds: [potongId], paymentMethod: 'QRIS', now })
  await prisma.$transaction((tx) => markPaid(tx, t.id, after(60e3)))
  await voidTransaction({ shopId, txId: t.id, reason: 'Refund', now: after(120e3) })
  expect((await getBalances(shopId, after(3600e3))).get(b)).toEqual({ shareRp: 0, cashRp: 0 })
  const kinds = (await prisma.ledgerEntry.findMany({ where: { shopId } })).map((e) => e.kind).sort()
  expect(kinds).toEqual(['TX_SHARE', 'VOID_SHARE'])
})

it('void transaksi shop lain → NOT_PAID', async () => {
  const { shopId, barberIds: [b], potongId } = await makeShop()
  const other = await makeShop()
  const t = await createTransaction({ shopId, barberId: b, serviceIds: [potongId], paymentMethod: 'CASH', now })
  expect(await code(voidTransaction({ shopId: other.shopId, txId: t.id, reason: 'x', now }))).toBe('NOT_PAID')
})

it('expireStaleTransactions mengubah PENDING lewat waktu jadi EXPIRED', async () => {
  const { shopId, barberIds: [b], potongId } = await makeShop()
  const t = await createTransaction({ shopId, barberId: b, serviceIds: [potongId], paymentMethod: 'QRIS', now })
  expect(await expireStaleTransactions(shopId, after(14 * 60e3))).toBe(0)
  expect(await expireStaleTransactions(shopId, after(15 * 60e3))).toBe(1)
  expect((await prisma.transaction.findUniqueOrThrow({ where: { id: t.id } })).status).toBe('EXPIRED')
  expect(await prisma.$transaction((tx) => markPaid(tx, t.id, after(16 * 60e3)))).toBe(false)
})
