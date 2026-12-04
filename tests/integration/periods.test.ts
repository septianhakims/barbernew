import { expect, it } from 'vitest'
import { prisma } from '@/server/db'
import { DomainError } from '@/server/errors'
import { getBalances } from '@/server/ledger'
import { buildSimulatedSettlement, handleMidtransNotification } from '@/server/payment'
import { closePeriod, listPeriods, markPeriodLinePaid, recordCashDeposit } from '@/server/periods'
import { createTransaction, voidTransaction } from '@/server/transactions'
import { makeShop } from '../helpers/factory'

const tue = new Date('2026-12-01T03:00:00Z') // Selasa 1 Des 10:00 WIB
const weekStart = new Date('2026-11-29T17:00:00Z') // Senin 30 Nov 00:00 WIB
const weekEnd = new Date('2026-12-06T17:00:00Z')
const nextWeekEnd = new Date('2026-12-13T17:00:00Z')
const afterWeek = new Date('2026-12-07T02:00:00Z')

async function code(p: Promise<unknown>) {
  try {
    await p
  } catch (e) {
    if (e instanceof DomainError) return e.code
    throw e
  }
  return 'NO_ERROR'
}

async function cash(shopId: string, barberId: string, serviceIds: string[], now = tue) {
  return createTransaction({ shopId, barberId, serviceIds, paymentMethod: 'CASH', now })
}

async function qrisPaid(shopId: string, barberId: string, serviceIds: string[], now = tue) {
  const t = await createTransaction({ shopId, barberId, serviceIds, paymentMethod: 'QRIS', now })
  await handleMidtransNotification(buildSimulatedSettlement(t), new Date(+now + 60e3))
  return t
}

it('tutup minggu: payout = share − cash, saldo minggu berikutnya mulai dari 0', async () => {
  const { shopId, barberIds: [b], potongId } = await makeShop()
  await cash(shopId, b, [potongId])
  await qrisPaid(shopId, b, [potongId, potongId])
  const { id } = await closePeriod({ shopId, weekStart, now: afterWeek })
  const close = await prisma.periodClose.findUniqueOrThrow({ where: { id }, include: { lines: true } })
  expect(close).toMatchObject({ start: weekStart, end: weekEnd, closedAt: afterWeek })
  expect(close.lines).toHaveLength(1)
  expect(close.lines[0]).toMatchObject({ barberId: b, shareRp: 60000, cashHeldRp: 50000, payoutRp: 10000, debtRp: 0, paidAt: null })
  expect((await getBalances(shopId, nextWeekEnd)).get(b)).toEqual({ shareRp: 0, cashRp: 0 })
  expect(await prisma.auditLog.count({ where: { shopId, action: 'PERIOD_CLOSE', entityId: id } })).toBe(1)
  const settle = await prisma.ledgerEntry.findMany({ where: { shopId, kind: 'SETTLEMENT' } })
  expect(settle.every((e) => +e.effectiveAt === +weekEnd && e.periodCloseId === id)).toBe(true)
})

it('utang barber terbawa ke minggu berikutnya', async () => {
  const { shopId, barberIds: [b], potongId } = await makeShop()
  await cash(shopId, b, [potongId])
  const { id } = await closePeriod({ shopId, weekStart, now: afterWeek })
  const line = await prisma.periodCloseLine.findFirstOrThrow({ where: { periodCloseId: id } })
  expect(line).toMatchObject({ shareRp: 20000, cashHeldRp: 50000, payoutRp: 0, debtRp: 30000 })
  expect((await getBalances(shopId, nextWeekEnd)).get(b)).toEqual({ shareRp: -30000, cashRp: 0 })
})

it('void transaksi dari minggu yang sudah ditutup masuk ke minggu berjalan, snapshot tidak berubah', async () => {
  const { shopId, barberIds: [b], potongId } = await makeShop()
  const t = await cash(shopId, b, [potongId])
  const { id } = await closePeriod({ shopId, weekStart, now: afterWeek })
  await voidTransaction({ shopId, txId: t.id, reason: 'Salah input', now: new Date('2026-12-08T03:00:00Z') })
  const line = await prisma.periodCloseLine.findFirstOrThrow({ where: { periodCloseId: id } })
  expect(line).toMatchObject({ shareRp: 20000, cashHeldRp: 50000, payoutRp: 0, debtRp: 30000 })
  expect((await getBalances(shopId, weekEnd)).get(b)).toEqual({ shareRp: 20000, cashRp: 50000 })
  expect((await getBalances(shopId, nextWeekEnd)).get(b)).toEqual({ shareRp: -50000, cashRp: -50000 })
})

it('NOT_ENDED, ALREADY_CLOSED, PREVIOUS_OPEN', async () => {
  const { shopId } = await makeShop()
  expect(await code(closePeriod({ shopId, weekStart, now: new Date(+weekEnd - 1) }))).toBe('NOT_ENDED')
  await closePeriod({ shopId, weekStart, now: afterWeek })
  expect(await code(closePeriod({ shopId, weekStart, now: afterWeek }))).toBe('ALREADY_CLOSED')
  const later = new Date('2026-12-21T03:00:00Z')
  expect(await code(closePeriod({ shopId, weekStart: nextWeekEnd, now: later }))).toBe('PREVIOUS_OPEN')
  await closePeriod({ shopId, weekStart: weekEnd, now: later })
  await closePeriod({ shopId, weekStart: nextWeekEnd, now: later })
  expect(await prisma.periodClose.count({ where: { shopId } })).toBe(3)
})

it('weekStart di tengah minggu dinormalkan ke Senin', async () => {
  const { shopId } = await makeShop()
  const { id } = await closePeriod({ shopId, weekStart: tue, now: afterWeek })
  expect((await prisma.periodClose.findUniqueOrThrow({ where: { id } })).start).toEqual(weekStart)
})

it('setoran melebihi saldo tunai → EXCEEDS_BALANCE; setoran valid mengurangi cash', async () => {
  const { shopId, barberIds: [b], potongId } = await makeShop()
  await cash(shopId, b, [potongId])
  const now = new Date(+tue + 3600e3)
  expect(await code(recordCashDeposit({ shopId, barberId: b, amountRp: 0, now }))).toBe('INVALID_AMOUNT')
  expect(await code(recordCashDeposit({ shopId, barberId: b, amountRp: 50001, now }))).toBe('EXCEEDS_BALANCE')
  await recordCashDeposit({ shopId, barberId: b, amountRp: 30000, now })
  expect((await getBalances(shopId, new Date(+now + 1))).get(b)).toEqual({ shareRp: 20000, cashRp: 20000 })
  expect(await prisma.auditLog.count({ where: { shopId, action: 'CASH_DEPOSIT' } })).toBe(1)
})

it('markPeriodLinePaid mengisi paidAt', async () => {
  const { shopId, barberIds: [b], potongId } = await makeShop()
  await cash(shopId, b, [potongId])
  const { id } = await closePeriod({ shopId, weekStart, now: afterWeek })
  const line = await prisma.periodCloseLine.findFirstOrThrow({ where: { periodCloseId: id } })
  await markPeriodLinePaid({ shopId, lineId: line.id, now: afterWeek })
  expect((await prisma.periodCloseLine.findUniqueOrThrow({ where: { id: line.id } })).paidAt).toEqual(afterWeek)
  const other = await makeShop()
  expect(await code(markPeriodLinePaid({ shopId: other.shopId, lineId: line.id, now: afterWeek }))).toBe('NOT_FOUND')
})

it('listPeriods: minggu berjalan sementara + minggu tertutup', async () => {
  const { shopId, barberIds: [b], potongId } = await makeShop()
  await cash(shopId, b, [potongId])
  await closePeriod({ shopId, weekStart, now: afterWeek })
  await qrisPaid(shopId, b, [potongId], new Date('2026-12-08T03:00:00Z'))
  const periods = await listPeriods(shopId, new Date('2026-12-08T05:00:00Z'))
  expect(periods.map((p) => [p.start, p.closed])).toEqual([[weekEnd, false], [weekStart, true]])
  expect(periods[0].lines[0]).toMatchObject({ barberId: b, name: 'Barber 1', shareRp: -10000, cashHeldRp: 0, payoutRp: 0, debtRp: 10000, paidAt: null })
  expect(periods[1].lines[0]).toMatchObject({ shareRp: 20000, cashHeldRp: 50000, debtRp: 30000 })
  expect(periods[1].closeId).toBeTruthy()
})

it('listPeriods: minggu berakhir yang belum ditutup ikut tampil (belum ditutup)', async () => {
  const { shopId, barberIds: [b], potongId } = await makeShop()
  await cash(shopId, b, [potongId])
  const periods = await listPeriods(shopId, new Date('2026-12-08T05:00:00Z'))
  expect(periods.map((p) => [p.start, p.closed])).toEqual([[weekEnd, false], [weekStart, false]])
  expect(periods[1].lines[0]).toMatchObject({ shareRp: 20000, cashHeldRp: 50000 })
})
