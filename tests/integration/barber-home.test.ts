import { expect, it } from 'vitest'
import { getBarberHome, getBarberTransaction } from '@/server/barber'
import { createTransaction } from '@/server/transactions'
import { makeShop } from '../helpers/factory'

const now = new Date('2026-12-04T08:00:00Z') // Jumat 15:00 WIB

it('ringkasan barber: saldo minggu ini, potongan hari ini WIB, daftar transaksi hari ini', async () => {
  const { shopId, barberIds: [b, b2], potongId, jenggotId } = await makeShop({ barbers: 2 })
  await createTransaction({ shopId, barberId: b, serviceIds: [potongId], paymentMethod: 'CASH', now: new Date('2026-12-03T16:30:00Z') }) // 23:30 WIB kemarin
  await createTransaction({ shopId, barberId: b, serviceIds: [potongId, jenggotId], paymentMethod: 'CASH', now: new Date('2026-12-03T17:30:00Z') }) // 00:30 WIB hari ini
  await createTransaction({ shopId, barberId: b, serviceIds: [potongId], paymentMethod: 'QRIS', now: new Date('2026-12-04T07:00:00Z') }) // PENDING
  await createTransaction({ shopId, barberId: b2, serviceIds: [potongId], paymentMethod: 'CASH', now })
  const h = await getBarberHome(shopId, b, now)
  expect(h.name).toBe('Barber 1')
  expect(h.shareRp).toBe(20000 + 30000)
  expect(h.cashRp).toBe(50000 + 75000)
  expect(h.todayCount).toBe(1)
  expect(h.today.map((t) => [t.services, t.paymentMethod, t.status])).toEqual([
    ['Potong rambut', 'QRIS', 'PENDING'],
    ['Potong rambut, Cukur jenggot', 'CASH', 'PAID'],
  ])
})

it('getBarberTransaction hanya untuk transaksi milik barber itu', async () => {
  const { shopId, barberIds: [b, b2], potongId } = await makeShop({ barbers: 2 })
  const t = await createTransaction({ shopId, barberId: b, serviceIds: [potongId], paymentMethod: 'QRIS', now })
  expect(await getBarberTransaction(shopId, b, t.id)).toMatchObject({ id: t.id, status: 'PENDING', totalRp: 50000 })
  expect(await getBarberTransaction(shopId, b2, t.id)).toBeNull()
})
