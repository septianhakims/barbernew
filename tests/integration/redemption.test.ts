import { beforeEach, expect, it } from 'vitest'
import { getStampStatus, requestRedemption } from '@/server/checkins'
import { prisma } from '@/server/db'
import { DomainError } from '@/server/errors'
import { createTransaction } from '@/server/transactions'
import { makeShop, makeVerifiedStamps } from '../helpers/factory'

const now = new Date('2026-12-04T03:00:00Z')
const phone = '081234567890'
let shopId: string, b: string, b2: string, potongId: string, jenggotId: string

async function code(p: Promise<unknown>) {
  try {
    await p
  } catch (e) {
    if (e instanceof DomainError) return e.code
    throw e
  }
  return 'NO_ERROR'
}

async function redeem(at = now) {
  const r = await requestRedemption({ shopId, rawPhone: '+62 812-3456-7890', barberId: b, now: at })
  if (!r.ok) throw new Error(r.reason)
  return r
}

beforeEach(async () => {
  const s = await makeShop({ barbers: 2 })
  ;({ shopId, potongId, jenggotId } = s)
  ;[b, b2] = s.barberIds
  await makeVerifiedStamps({ shopId, barberId: b, phone, n: 10, before: now })
})

it('penukaran: potong gratis + jenggot dibayar tunai', async () => {
  const r = await redeem()
  expect(r.code).toMatch(/^\d{4}$/)
  expect(r.expiresAt).toEqual(new Date(+now + 3 * 3600e3))
  const t = await createTransaction({ shopId, barberId: b, serviceIds: [potongId, jenggotId], paymentMethod: 'CASH', redeemCode: r.code, now })
  const row = await prisma.transaction.findUniqueOrThrow({ where: { id: t.id }, include: { lines: true } })
  expect(row).toMatchObject({ discountRp: 50000, totalRp: 25000, barberShareRp: 30000, ownerShareRp: -5000, paymentMethod: 'CASH', status: 'PAID' })
  expect(row.redemptionId).not.toBeNull()
  expect(row.lines.find((l) => l.serviceId === potongId)!.discountRp).toBe(50000)
})

it('hanya potong gratis → NONE, PAID, total 0', async () => {
  const r = await redeem()
  const t = await createTransaction({ shopId, barberId: b, serviceIds: [potongId], paymentMethod: 'QRIS', redeemCode: r.code, now })
  expect(t).toMatchObject({ status: 'PAID', totalRp: 0, qrString: null })
  expect(await prisma.transaction.findUniqueOrThrow({ where: { id: t.id } })).toMatchObject({ paymentMethod: 'NONE', feeRp: 0 })
})

it('permintaan ulang saat masih aktif mengembalikan kode yang sama', async () => {
  const r1 = await redeem()
  const r2 = await redeem(new Date(+now + 60e3))
  expect(r2).toEqual(r1)
})

it('setelah tukar, stempel berkurang 10', async () => {
  await redeem()
  expect(await getStampStatus(shopId, phone, new Date(+now + 60e3))).toMatchObject({ totalStamps: 0, balance: 0, canRedeem: false })
})

it('kode dipakai dua kali → USED', async () => {
  const r = await redeem()
  await createTransaction({ shopId, barberId: b, serviceIds: [potongId], paymentMethod: 'CASH', redeemCode: r.code, now })
  expect(await code(createTransaction({ shopId, barberId: b, serviceIds: [potongId], paymentMethod: 'CASH', redeemCode: r.code, now }))).toBe('USED')
})

it('dua pemakaian bersamaan: hanya satu berhasil', async () => {
  const r = await redeem()
  const results = await Promise.all([1, 2].map(() =>
    code(createTransaction({ shopId, barberId: b, serviceIds: [potongId], paymentMethod: 'CASH', redeemCode: r.code, now }))))
  expect(results.sort()).toEqual(['NO_ERROR', 'USED'])
})

it('kode barber lain → WRONG_BARBER', async () => {
  const r = await redeem()
  expect(await code(createTransaction({ shopId, barberId: b2, serviceIds: [potongId], paymentMethod: 'CASH', redeemCode: r.code, now }))).toBe('WRONG_BARBER')
})

it('kode lewat 3 jam → EXPIRED', async () => {
  const r = await redeem()
  expect(await code(createTransaction({ shopId, barberId: b, serviceIds: [potongId], paymentMethod: 'CASH', redeemCode: r.code, now: new Date(+now + 3 * 3600e3) }))).toBe('EXPIRED')
})

it('kode tidak dikenal → INVALID_CODE; tanpa layanan potong → NO_HAIRCUT_LINE', async () => {
  const r = await redeem()
  const bad = r.code === '0000' ? '0001' : '0000'
  expect(await code(createTransaction({ shopId, barberId: b, serviceIds: [potongId], paymentMethod: 'CASH', redeemCode: bad, now }))).toBe('INVALID_CODE')
  expect(await code(createTransaction({ shopId, barberId: b, serviceIds: [jenggotId], paymentMethod: 'CASH', redeemCode: r.code, now }))).toBe('NO_HAIRCUT_LINE')
  // kode tidak terpakai oleh transaksi yang gagal
  const t = await createTransaction({ shopId, barberId: b, serviceIds: [potongId], paymentMethod: 'CASH', redeemCode: r.code, now })
  expect(t.totalRp).toBe(0)
})

it('stempel kurang → NOT_ENOUGH_STAMPS; nomor tidak valid → INVALID_PHONE', async () => {
  expect(await requestRedemption({ shopId, rawPhone: '081299998888', barberId: b, now })).toEqual({ ok: false, reason: 'NOT_ENOUGH_STAMPS' })
  expect(await requestRedemption({ shopId, rawPhone: 'abc', barberId: b, now })).toEqual({ ok: false, reason: 'INVALID_PHONE' })
})

it('QRIS + kode lalu kedaluwarsa (lokal) → kode bisa dipakai lagi', async () => {
  const { expireStaleTransactions } = await import('@/server/transactions')
  const r = await redeem()
  const t = await createTransaction({ shopId, barberId: b, serviceIds: [potongId, jenggotId], paymentMethod: 'QRIS', redeemCode: r.code, now })
  expect(await expireStaleTransactions(shopId, new Date(+now + 15 * 60e3))).toBe(1)
  expect((await prisma.transaction.findUniqueOrThrow({ where: { id: t.id } })).redemptionId).toBeNull()
  const again = await createTransaction({ shopId, barberId: b, serviceIds: [potongId], paymentMethod: 'CASH', redeemCode: r.code, now: new Date(+now + 16 * 60e3) })
  expect(again.totalRp).toBe(0)
})

it('QRIS + kode lalu Midtrans expire → kode dilepas', async () => {
  const { handleMidtransNotification, serverKey } = await import('@/server/payment')
  const { createHash } = await import('node:crypto')
  const r = await redeem()
  const t = await createTransaction({ shopId, barberId: b, serviceIds: [potongId, jenggotId], paymentMethod: 'QRIS', redeemCode: r.code, now })
  const n = { order_id: t.id, status_code: '407', gross_amount: '25000.00', transaction_status: 'expire' }
  const signature_key = createHash('sha512').update(n.order_id + n.status_code + n.gross_amount + serverKey()).digest('hex')
  expect(await handleMidtransNotification({ ...n, signature_key }, new Date(+now + 16 * 60e3))).toBe('applied')
  expect((await prisma.redemption.findFirstOrThrow({ where: { shopId, code: r.code } })).usedAt).toBeNull()
})
