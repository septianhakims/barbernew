import { expect, it } from 'vitest'
import { computeShares, formatRupiah, qrisFee } from '@/domain/money'
import { canTransition, mapMidtransStatus } from '@/domain/transaction'

const potong = { serviceId: 's1', name: 'Potong rambut', priceRp: 50000 }
const jenggot = { serviceId: 's2', name: 'Cukur jenggot', priceRp: 25000 }

it('60/40 dari harga kotor', () =>
  expect(computeShares({ lines: [potong], discountRp: 0, barberPct: 40 }))
    .toEqual({ grossRp: 50000, totalRp: 50000, barberShareRp: 20000, ownerShareRp: 30000 }))

it('bagian barber dibulatkan ke bawah', () => {
  const r = computeShares({ lines: [{ ...potong, priceRp: 33333 }], discountRp: 0, barberPct: 40 })
  expect([r.barberShareRp, r.ownerShareRp]).toEqual([13333, 20000])
})

it('potong gratis: barber tetap 40% harga normal, pemilik menanggung diskon', () =>
  expect(computeShares({ lines: [potong, jenggot], discountRp: 50000, barberPct: 40 }))
    .toEqual({ grossRp: 75000, totalRp: 25000, barberShareRp: 30000, ownerShareRp: -5000 }))

it('fee QRIS', () => {
  expect(qrisFee(50000, 0.7)).toBe(350)
  expect(qrisFee(33333, 0.7)).toBe(233)
})

it('format rupiah', () => {
  expect(formatRupiah(50000)).toBe(
    new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(50000),
  )
  expect(formatRupiah(50000)).toMatch(/Rp\s?50\.000/)
})

it('transisi status', () => {
  expect(canTransition('PENDING', 'PAID')).toBe(true)
  expect(canTransition('PAID', 'VOIDED')).toBe(true)
  expect(canTransition('PAID', 'PENDING')).toBe(false)
  expect(canTransition('EXPIRED', 'PAID')).toBe(false)
  expect(canTransition('VOIDED', 'PAID')).toBe(false)
})

it('status Midtrans', () => {
  expect(['settlement', 'capture', 'expire', 'cancel', 'deny', 'pending'].map(mapMidtransStatus))
    .toEqual(['PAID', 'PAID', 'EXPIRED', 'CANCELLED', 'CANCELLED', null])
})
