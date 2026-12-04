import { expect, it } from 'vitest'
import { prisma } from '@/server/db'
import { DomainError } from '@/server/errors'
import { listCashDeposits, listOwnerTransactions } from '@/server/owner'
import { recordCashDeposit } from '@/server/periods'
import { updateBarber, updateStampsForFree, upsertService } from '@/server/settings'
import { createTransaction, voidTransaction } from '@/server/transactions'
import { makeShop } from '../helpers/factory'

const now = new Date('2026-12-04T03:00:00Z')

async function code(p: Promise<unknown>) {
  try {
    await p
  } catch (e) {
    if (e instanceof DomainError) return e.code
    throw e
  }
  return 'NO_ERROR'
}

it('ubah sharePct jadi 50: transaksi lama tetap, transaksi baru 50%', async () => {
  const { shopId, barberIds: [b], potongId } = await makeShop()
  const old = await createTransaction({ shopId, barberId: b, serviceIds: [potongId], paymentMethod: 'CASH', now })
  await updateBarber(shopId, b, { sharePct: 50 })
  const fresh = await createTransaction({ shopId, barberId: b, serviceIds: [potongId], paymentMethod: 'CASH', now })
  expect(await prisma.transaction.findUniqueOrThrow({ where: { id: old.id } })).toMatchObject({ barberSharePct: 40, barberShareRp: 20000 })
  expect(await prisma.transaction.findUniqueOrThrow({ where: { id: fresh.id } })).toMatchObject({ barberSharePct: 50, barberShareRp: 25000 })
  expect(await prisma.auditLog.count({ where: { shopId, action: 'BARBER_UPDATE' } })).toBe(1)
})

it('sharePct tidak valid → INVALID_PCT; barber shop lain → NOT_FOUND', async () => {
  const { shopId, barberIds: [b] } = await makeShop()
  expect(await code(updateBarber(shopId, b, { sharePct: 120 }))).toBe('INVALID_PCT')
  expect(await code(updateBarber(shopId, b, { sharePct: 40.5 }))).toBe('INVALID_PCT')
  const other = await makeShop()
  expect(await code(updateBarber(other.shopId, b, { name: 'X' }))).toBe('NOT_FOUND')
})

it('upsertService: tambah, ubah, harga harus > 0', async () => {
  const { shopId, potongId } = await makeShop()
  const id = await upsertService(shopId, { name: 'Creambath', priceRp: 40000, isHaircut: false, active: true })
  expect(await prisma.service.findUniqueOrThrow({ where: { id } })).toMatchObject({ shopId, name: 'Creambath', priceRp: 40000 })
  await upsertService(shopId, { id: potongId, name: 'Potong rambut', priceRp: 55000, isHaircut: true, active: false })
  expect(await prisma.service.findUniqueOrThrow({ where: { id: potongId } })).toMatchObject({ priceRp: 55000, active: false })
  expect(await code(upsertService(shopId, { name: 'X', priceRp: 0, isHaircut: false, active: true }))).toBe('INVALID_PRICE')
  const other = await makeShop()
  expect(await code(upsertService(other.shopId, { id: potongId, name: 'X', priceRp: 1, isHaircut: false, active: true }))).toBe('NOT_FOUND')
})

it('updateStampsForFree 1–50', async () => {
  const { shopId } = await makeShop()
  await updateStampsForFree(shopId, 8)
  expect((await prisma.shop.findUniqueOrThrow({ where: { id: shopId } })).stampsForFree).toBe(8)
  expect(await code(updateStampsForFree(shopId, 0))).toBe('INVALID_STAMPS')
  expect(await code(updateStampsForFree(shopId, 51))).toBe('INVALID_STAMPS')
})

it('listOwnerTransactions filter tanggal WIB & barber, termasuk VOIDED dengan alasan', async () => {
  const { shopId, barberIds: [a, b], potongId } = await makeShop({ barbers: 2 })
  const t1 = await createTransaction({ shopId, barberId: a, serviceIds: [potongId], paymentMethod: 'CASH', now })
  await createTransaction({ shopId, barberId: b, serviceIds: [potongId], paymentMethod: 'CASH', now })
  await createTransaction({ shopId, barberId: a, serviceIds: [potongId], paymentMethod: 'CASH', now: new Date('2026-12-03T03:00:00Z') })
  await voidTransaction({ shopId, txId: t1.id, reason: 'Salah input', now })
  const rows = await listOwnerTransactions(shopId, { from: new Date('2026-12-03T17:00:00Z'), to: new Date('2026-12-04T17:00:00Z'), barberId: a })
  expect(rows).toHaveLength(1)
  expect(rows[0]).toMatchObject({ id: t1.id, status: 'VOIDED', voidReason: 'Salah input', barberName: 'Barber 1', services: 'Potong rambut' })
})

it('listCashDeposits menampilkan riwayat setoran', async () => {
  const { shopId, barberIds: [b], potongId } = await makeShop()
  await createTransaction({ shopId, barberId: b, serviceIds: [potongId], paymentMethod: 'CASH', now })
  await recordCashDeposit({ shopId, barberId: b, amountRp: 30000, now: new Date(+now + 60e3) })
  expect(await listCashDeposits(shopId)).toEqual([{ id: expect.any(String), at: new Date(+now + 60e3), barberName: 'Barber 1', amountRp: 30000 }])
})
