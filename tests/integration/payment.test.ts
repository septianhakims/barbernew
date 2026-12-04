import { createHash } from 'node:crypto'
import { expect, it } from 'vitest'
import { POST } from '@/app/api/midtrans/notification/route'
import { prisma } from '@/server/db'
import {
  buildSimulatedSettlement,
  handleMidtransNotification,
  serverKey,
  verifyMidtransSignature,
  type MidtransNotification,
} from '@/server/payment'
import { createTransaction, expireStaleTransactions } from '@/server/transactions'
import { makeShop } from '../helpers/factory'

const now = new Date('2026-12-04T03:00:00Z')
const later = (min: number) => new Date(+now + min * 60e3)

function notif(orderId: string, status: string, gross: string): MidtransNotification {
  const status_code = status === 'settlement' ? '200' : '407'
  const signature_key = createHash('sha512').update(orderId + status_code + gross + serverKey()).digest('hex')
  return { order_id: orderId, status_code, gross_amount: gross, transaction_status: status, signature_key }
}

async function qrisTx() {
  const { shopId, barberIds: [b], potongId } = await makeShop()
  const t = await createTransaction({ shopId, barberId: b, serviceIds: [potongId], paymentMethod: 'QRIS', now })
  return { shopId, t }
}

it('settlement → PAID + ledger; settlement kedua → ignored, ledger tidak dobel', async () => {
  const { shopId, t } = await qrisTx()
  expect(await handleMidtransNotification(notif(t.id, 'settlement', '50000.00'), later(1))).toBe('applied')
  expect(await handleMidtransNotification(notif(t.id, 'settlement', '50000.00'), later(2))).toBe('ignored')
  expect((await prisma.transaction.findUniqueOrThrow({ where: { id: t.id } })).status).toBe('PAID')
  expect(await prisma.ledgerEntry.count({ where: { shopId } })).toBe(1)
})

it('settlement setelah expire → ignored, status tetap EXPIRED', async () => {
  const { shopId, t } = await qrisTx()
  expect(await handleMidtransNotification(notif(t.id, 'expire', '50000.00'), later(16))).toBe('applied')
  expect(await handleMidtransNotification(notif(t.id, 'settlement', '50000.00'), later(17))).toBe('ignored')
  expect((await prisma.transaction.findUniqueOrThrow({ where: { id: t.id } })).status).toBe('EXPIRED')
  expect(await prisma.ledgerEntry.count({ where: { shopId } })).toBe(0)
})

it('settlement setelah expire lokal (cron) → ignored', async () => {
  const { shopId, t } = await qrisTx()
  await expireStaleTransactions(shopId, later(15))
  expect(await handleMidtransNotification(notif(t.id, 'settlement', '50000.00'), later(16))).toBe('ignored')
  expect((await prisma.transaction.findUniqueOrThrow({ where: { id: t.id } })).status).toBe('EXPIRED')
})

it('expire setelah PAID → ignored, status tetap PAID', async () => {
  const { t } = await qrisTx()
  await handleMidtransNotification(notif(t.id, 'settlement', '50000.00'), later(1))
  expect(await handleMidtransNotification(notif(t.id, 'expire', '50000.00'), later(16))).toBe('ignored')
  expect((await prisma.transaction.findUniqueOrThrow({ where: { id: t.id } })).status).toBe('PAID')
})

it('gross_amount tidak cocok → ignored', async () => {
  const { t } = await qrisTx()
  expect(await handleMidtransNotification(notif(t.id, 'settlement', '1000.00'), later(1))).toBe('ignored')
  expect((await prisma.transaction.findUniqueOrThrow({ where: { id: t.id } })).status).toBe('PENDING')
})

it('order tidak dikenal / status pending → ignored', async () => {
  const { t } = await qrisTx()
  expect(await handleMidtransNotification(notif('tidak-ada', 'settlement', '50000.00'), later(1))).toBe('ignored')
  expect(await handleMidtransNotification(notif(t.id, 'pending', '50000.00'), later(1))).toBe('ignored')
})

it('buildSimulatedSettlement lolos verifikasi dan membuat PAID', async () => {
  const { t } = await qrisTx()
  const n = buildSimulatedSettlement({ id: t.id, totalRp: t.totalRp })
  expect(n).toMatchObject({ order_id: t.id, status_code: '200', gross_amount: '50000.00', transaction_status: 'settlement' })
  expect(verifyMidtransSignature(n, serverKey())).toBe(true)
  expect(await handleMidtransNotification(n, later(1))).toBe('applied')
  expect((await prisma.transaction.findUniqueOrThrow({ where: { id: t.id } })).status).toBe('PAID')
})

it('route: signature salah → 401, valid → 200 { result }', async () => {
  const { t } = await qrisTx()
  const req = (body: unknown) =>
    new Request('http://localhost/api/midtrans/notification', { method: 'POST', body: JSON.stringify(body) })
  const bad = { ...notif(t.id, 'settlement', '50000.00'), signature_key: 'x' }
  expect((await POST(req(bad))).status).toBe(401)
  const res = await POST(req(notif(t.id, 'settlement', '50000.00')))
  expect(res.status).toBe(200)
  expect(await res.json()).toEqual({ result: 'applied' })
})

it('settlement terlambat setelah expire → status tetap, tercatat LATE_SETTLEMENT, muncul di dashboard', async () => {
  const { getDashboard } = await import('@/server/reports')
  const { shopId, t } = await qrisTx()
  await expireStaleTransactions(shopId, later(15))
  expect(await handleMidtransNotification(notif(t.id, 'settlement', '50000.00'), later(16))).toBe('ignored')
  expect((await prisma.transaction.findUniqueOrThrow({ where: { id: t.id } })).status).toBe('EXPIRED')
  expect(await prisma.auditLog.count({ where: { shopId, action: 'LATE_SETTLEMENT', entityId: t.id } })).toBe(1)
  expect((await getDashboard(shopId, later(20))).lateSettlements).toEqual([{ txId: t.id, totalRp: 50000, at: later(16) }])
})
