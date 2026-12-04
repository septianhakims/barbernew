import { createHash } from 'node:crypto'
import { expect, it } from 'vitest'
import { verifyMidtransSignature, type MidtransNotification } from '@/server/payment'

const key = 'SB-Mid-server-abc'
const base = { order_id: 'tx_1', status_code: '200', gross_amount: '50000.00', transaction_status: 'settlement' }
const sign = (n: typeof base, k: string) =>
  createHash('sha512').update(n.order_id + n.status_code + n.gross_amount + k).digest('hex')

it('signature valid / tidak valid', () => {
  const n: MidtransNotification = { ...base, signature_key: sign(base, key) }
  expect(verifyMidtransSignature(n, key)).toBe(true)
  expect(verifyMidtransSignature(n, 'kunci-lain')).toBe(false)
  expect(verifyMidtransSignature({ ...n, gross_amount: '1.00' }, key)).toBe(false)
  expect(verifyMidtransSignature({ ...n, signature_key: 'abc' }, key)).toBe(false)
})
