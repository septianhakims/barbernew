import { expect, it } from 'vitest'
import { prisma } from '@/server/db'
import { createCheckIn, getStampStatus } from '@/server/checkins'
import { insertPaidTx, makeShop } from '../helpers/factory'

const now = new Date('2026-12-04T03:00:00Z')

it('format nomor berbeda = pelanggan yang sama, check-in kedua dalam 3 jam ditolak', async () => {
  const { shopId, barberIds: [b] } = await makeShop()
  expect((await createCheckIn({ shopId, rawPhone: '+62 812-3456-7890', barberId: b, ipHash: 'x', now })).ok).toBe(true)
  const r = await createCheckIn({ shopId, rawPhone: '081234567890', barberId: b, ipHash: 'x', now: new Date(+now + 2 * 3600e3) })
  expect(r).toEqual({ ok: false, reason: 'TOO_SOON' })
  expect(await prisma.customer.count({ where: { shopId } })).toBe(1)
})

it('check-in setelah 3 jam diterima', async () => {
  const { shopId, barberIds: [b] } = await makeShop()
  await createCheckIn({ shopId, rawPhone: '6281234567890', barberId: b, ipHash: 'x', now })
  const r = await createCheckIn({ shopId, rawPhone: '081234567890', barberId: b, ipHash: 'x', now: new Date(+now + 3 * 3600e3) })
  expect(r.ok).toBe(true)
  expect(await prisma.checkIn.count({ where: { shopId } })).toBe(2)
})

it('nomor tidak valid & barber nonaktif ditolak', async () => {
  const { shopId, barberIds: [b] } = await makeShop()
  expect(await createCheckIn({ shopId, rawPhone: 'abc', barberId: b, ipHash: 'x', now }))
    .toEqual({ ok: false, reason: 'INVALID_PHONE' })
  await prisma.barber.update({ where: { id: b }, data: { active: false } })
  expect(await createCheckIn({ shopId, rawPhone: '081234567890', barberId: b, ipHash: 'x', now }))
    .toEqual({ ok: false, reason: 'BARBER_INACTIVE' })
  const other = await makeShop()
  expect(await createCheckIn({ shopId, rawPhone: '081234567890', barberId: other.barberIds[0], ipHash: 'x', now }))
    .toEqual({ ok: false, reason: 'BARBER_INACTIVE' })
})

it('lebih dari 20 check-in per IP per jam → RATE_LIMITED', async () => {
  const { shopId, barberIds: [b] } = await makeShop()
  for (let i = 0; i < 20; i++) {
    const r = await createCheckIn({ shopId, rawPhone: `08123400${String(i).padStart(4, '0')}`, barberId: b, ipHash: 'ip1', now: new Date(+now + i * 1000) })
    expect(r.ok).toBe(true)
  }
  expect(await createCheckIn({ shopId, rawPhone: '081299990000', barberId: b, ipHash: 'ip1', now: new Date(+now + 30_000) }))
    .toEqual({ ok: false, reason: 'RATE_LIMITED' })
  expect((await createCheckIn({ shopId, rawPhone: '081299990000', barberId: b, ipHash: 'ip2', now: new Date(+now + 30_000) })).ok).toBe(true)
  expect((await createCheckIn({ shopId, rawPhone: '081299990001', barberId: b, ipHash: 'ip1', now: new Date(+now + 3601_000) })).ok).toBe(true)
})

it('stempel terverifikasi hanya yang punya pasangan transaksi PAID', async () => {
  const { shopId, barberIds: [b] } = await makeShop()
  const t1 = now
  const t2 = new Date(+now + 24 * 3600e3)
  await createCheckIn({ shopId, rawPhone: '081234567890', barberId: b, ipHash: 'x', now: t1 })
  await createCheckIn({ shopId, rawPhone: '081234567890', barberId: b, ipHash: 'x', now: t2 })
  await insertPaidTx({ shopId, barberId: b, at: new Date(+t1 + 10 * 60e3) })
  expect(await getStampStatus(shopId, '081234567890', new Date(+t2 + 60e3)))
    .toEqual({ totalStamps: 2, verifiedStamps: 1, balance: 1, canRedeem: false, stampsForFree: 10 })
})

it('createCheckIn mengembalikan status stempel', async () => {
  const { shopId, barberIds: [b] } = await makeShop()
  const r = await createCheckIn({ shopId, rawPhone: '081234567890', barberId: b, ipHash: 'x', now })
  expect(r).toEqual({ ok: true, status: { totalStamps: 1, verifiedStamps: 0, balance: 0, canRedeem: false, stampsForFree: 10 } })
})

it('nomor belum pernah check-in → semua nol', async () => {
  const { shopId } = await makeShop()
  expect(await getStampStatus(shopId, '081234567890', now))
    .toEqual({ totalStamps: 0, verifiedStamps: 0, balance: 0, canRedeem: false, stampsForFree: 10 })
})

it('pelanggan tiap 3 minggu selama 6+ bulan tetap bisa tukar, lalu mulai lagi dari 0', async () => {
  const { shopId, barberIds: [b] } = await makeShop()
  const start = new Date('2026-03-01T03:00:00Z')
  const visit = async (k: number) => {
    const at = new Date(+start + k * 21 * 24 * 3600e3)
    const r = await createCheckIn({ shopId, rawPhone: '081234567890', barberId: b, ipHash: 'x', now: at })
    expect(r.ok).toBe(true)
    await insertPaidTx({ shopId, barberId: b, at: new Date(+at + 10 * 60e3) })
    return at
  }
  let last = start
  for (let k = 0; k < 10; k++) last = await visit(k)
  const after10 = new Date(+last + 3600e3)
  expect(await getStampStatus(shopId, '081234567890', after10)).toMatchObject({ verifiedStamps: 10, balance: 10, canRedeem: true })
  const { requestRedemption } = await import('@/server/checkins')
  const { createTransaction } = await import('@/server/transactions')
  const red = await requestRedemption({ shopId, rawPhone: '081234567890', barberId: b, now: after10 })
  if (!red.ok) throw new Error(red.reason)
  const potong = await prisma.service.findFirstOrThrow({ where: { shopId, isHaircut: true } })
  await createTransaction({ shopId, barberId: b, serviceIds: [potong.id], paymentMethod: 'CASH', redeemCode: red.code, now: after10 })
  expect(await getStampStatus(shopId, '081234567890', new Date(+after10 + 60e3))).toMatchObject({ balance: 0, canRedeem: false })
  for (let k = 10; k < 20; k++) last = await visit(k)
  expect(await getStampStatus(shopId, '081234567890', new Date(+last + 3600e3))).toMatchObject({ balance: 10, canRedeem: true })
})
