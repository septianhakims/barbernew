import { expect, it } from 'vitest'
import { requestRedemption } from '@/server/checkins'
import { prisma } from '@/server/db'
import { getDashboard, getUnmatchedCheckIns } from '@/server/reports'
import { buildSimulatedSettlement, handleMidtransNotification } from '@/server/payment'
import { createTransaction } from '@/server/transactions'
import { insertPaidTx, makeShop, makeVerifiedStamps } from '../helpers/factory'

const at = (hm: string, day = '2026-12-04') => new Date(`${day}T${hm}:00+07:00`)
const now = at('15:00')

async function setup() {
  const s = await makeShop({ barbers: 2 })
  const [andi, budi] = s.barberIds
  await prisma.barber.update({ where: { id: andi }, data: { name: 'Andi' } })
  await prisma.barber.update({ where: { id: budi }, data: { name: 'Budi' } })
  const cust = await prisma.customer.create({ data: { shopId: s.shopId, phone: '081234567890' } })
  const other = await prisma.customer.create({ data: { shopId: s.shopId, phone: '085700001111' } })
  for (const [c, hm] of [[other, '09:00'], [other, '12:00'], [cust, '13:30']] as const)
    await prisma.checkIn.create({ data: { shopId: s.shopId, customerId: c.id, barberId: budi, at: at(hm), ipHash: 'x' } })
  await insertPaidTx({ shopId: s.shopId, barberId: budi, at: at('09:10') })
  await insertPaidTx({ shopId: s.shopId, barberId: budi, at: at('12:10') })
  return { ...s, andi, budi }
}

it('gaps per barber hari ini (WIB), semua barber tampil', async () => {
  const { shopId, andi, budi } = await setup()
  const d = await getDashboard(shopId, now)
  expect(d.dayKey).toBe('2026-12-04')
  expect(d.gaps).toEqual([
    { barberId: andi, name: 'Andi', checkIns: 0, transactions: 0, gap: 0 },
    { barberId: budi, name: 'Budi', checkIns: 3, transactions: 2, gap: 1 },
  ])
})

it('check-in tanpa pasangan, nomor tersamar', async () => {
  const { shopId } = await setup()
  const rows = await getUnmatchedCheckIns(shopId, '2026-12-04')
  expect(rows).toEqual([{ id: expect.any(String), at: at('13:30'), barberName: 'Budi', phoneMasked: '0812****7890' }])
})

it('check-in 23:50 berpasangan dengan transaksi 00:20 hari berikutnya', async () => {
  const { shopId, andi } = await setup()
  const c = await prisma.customer.create({ data: { shopId, phone: '081311112222' } })
  await prisma.checkIn.create({ data: { shopId, customerId: c.id, barberId: andi, at: at('23:50'), ipHash: 'x' } })
  await insertPaidTx({ shopId, barberId: andi, at: at('00:20', '2026-12-05') })
  const rows = await getUnmatchedCheckIns(shopId, '2026-12-04')
  expect(rows.map((r) => r.barberName)).toEqual(['Budi'])
})

it('revenue memisahkan QRIS, tunai, promo, biaya QRIS', async () => {
  const s = await makeShop()
  const [b] = s.barberIds
  await makeVerifiedStamps({ shopId: s.shopId, barberId: b, phone: '081234567890', n: 10, before: at('00:30') })
  await createTransaction({ shopId: s.shopId, barberId: b, serviceIds: [s.potongId], paymentMethod: 'CASH', now: at('10:00') })
  const q = await createTransaction({ shopId: s.shopId, barberId: b, serviceIds: [s.potongId], paymentMethod: 'QRIS', now: at('11:00') })
  await handleMidtransNotification(buildSimulatedSettlement(q), at('11:01'))
  await createTransaction({ shopId: s.shopId, barberId: b, serviceIds: [s.potongId], paymentMethod: 'QRIS', now: at('11:30') }) // PENDING, tidak dihitung
  const r = await requestRedemption({ shopId: s.shopId, rawPhone: '081234567890', barberId: b, now: at('12:00') })
  if (!r.ok) throw new Error(r.reason)
  await createTransaction({ shopId: s.shopId, barberId: b, serviceIds: [s.potongId, s.jenggotId], paymentMethod: 'CASH', redeemCode: r.code, now: at('12:05') })
  const d = await getDashboard(s.shopId, now)
  expect(d.revenue).toEqual({ qrisRp: 50000, cashRp: 75000, promoRp: 50000, feeRp: 350 })
  expect(d.cashHeld).toEqual([{ barberId: b, name: 'Barber 1', rp: 75000 }])
})
