import { expect, it } from 'vitest'
import { generateRedeemCode, maskPhone, normalizePhone, stampBalance } from '@/domain/customer'

it('normalisasi nomor HP', () => {
  for (const raw of ['+62 812-3456-7890', '6281234567890', '081234567890', '0812 3456 7890'])
    expect(normalizePhone(raw)).toBe('081234567890')
  expect(normalizePhone('abc')).toBeNull()
  expect(normalizePhone('0812')).toBeNull()
})

it('samarkan', () => expect(maskPhone('081234567890')).toBe('0812****7890'))

it('saldo stempel', () => {
  expect(stampBalance({ verified: 12, reserved: 1, stampsForFree: 10 })).toEqual({ balance: 2, canRedeem: false })
  expect(stampBalance({ verified: 10, reserved: 0, stampsForFree: 10 })).toEqual({ balance: 10, canRedeem: true })
})

it('kode 4 digit', () => expect(generateRedeemCode(() => 0.0042)).toBe('0042'))
