import { expect, it } from 'vitest'
import { prisma } from '@/server/db'
import { appendLedger, getBalances } from '@/server/ledger'
import { makeShop } from '../helpers/factory'

it('saldo hanya menghitung entri sebelum asOf', async () => {
  const { shopId, barberIds: [b] } = await makeShop()
  await prisma.$transaction((tx) => appendLedger(tx, [
    { shopId, barberId: b, account: 'SHARE', kind: 'TX_SHARE', amountRp: 20000, effectiveAt: new Date('2026-12-01T03:00:00Z') },
    { shopId, barberId: b, account: 'CASH', kind: 'TX_CASH', amountRp: 50000, effectiveAt: new Date('2026-12-01T03:00:00Z') },
    { shopId, barberId: b, account: 'SHARE', kind: 'TX_SHARE', amountRp: 10000, effectiveAt: new Date('2026-12-08T03:00:00Z') },
  ]))
  expect((await getBalances(shopId, new Date('2026-12-06T17:00:00Z'))).get(b)).toEqual({ shareRp: 20000, cashRp: 50000 })
})

it('barber tanpa entri bernilai 0', async () => {
  const { shopId, barberIds } = await makeShop({ barbers: 2 })
  expect((await getBalances(shopId, new Date())).get(barberIds[1])).toEqual({ shareRp: 0, cashRp: 0 })
})

it('entri bernilai 0 dilewati', async () => {
  const { shopId, barberIds: [b] } = await makeShop()
  await prisma.$transaction((tx) => appendLedger(tx, [
    { shopId, barberId: b, account: 'CASH', kind: 'TX_CASH', amountRp: 0, effectiveAt: new Date() },
  ]))
  expect(await prisma.ledgerEntry.count({ where: { shopId } })).toBe(0)
})
