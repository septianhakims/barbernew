import { expect, it } from 'vitest'
import { computeSettlement } from '@/domain/payout'

it('payout positif', () => expect(computeSettlement(100000, 30000))
  .toEqual({ payoutRp: 70000, debtRp: 0, shareSettleRp: -100000, cashSettleRp: -30000 }))

it('barber berutang: utang terbawa sebagai saldo SHARE negatif', () => {
  const s = computeSettlement(20000, 50000)
  expect(s).toEqual({ payoutRp: 0, debtRp: 30000, shareSettleRp: -50000, cashSettleRp: -50000 })
  expect(20000 + s.shareSettleRp).toBe(-30000)
})

it('nol tetap nol (bukan -0)', () => {
  const s = computeSettlement(0, 0)
  expect(s).toEqual({ payoutRp: 0, debtRp: 0, shareSettleRp: 0, cashSettleRp: 0 })
  expect(Object.is(s.shareSettleRp, 0) && Object.is(s.cashSettleRp, 0)).toBe(true)
})
