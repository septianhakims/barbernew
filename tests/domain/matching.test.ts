import { expect, it } from 'vitest'
import { dailyGap, matchCheckIns } from '@/domain/matching'

const at = (s: string) => new Date(`2026-12-04T${s}:00+07:00`)
const c = (id: string, b: string, t: string) => ({ id, barberId: b, at: at(t) })

it('pasangan terdekat, satu transaksi untuk satu check-in', () => {
  const r = matchCheckIns([c('c1', 'A', '10:00'), c('c2', 'A', '10:05')], [c('t1', 'A', '10:30')])
  expect([...r.pairs]).toEqual([['c2', 't1']])
  expect(r.unmatchedCheckInIds).toEqual(['c1'])
})

it('barber berbeda tidak berpasangan', () =>
  expect(matchCheckIns([c('c1', 'A', '10:00')], [c('t1', 'B', '10:00')]).unmatchedCheckInIds).toEqual(['c1']))

it('jendela 90 menit inklusif', () => {
  expect(matchCheckIns([c('c1', 'A', '10:00')], [c('t1', 'A', '11:30')]).pairs.size).toBe(1)
  expect(matchCheckIns([c('c1', 'A', '10:00')], [c('t1', 'A', '11:31')]).pairs.size).toBe(0)
})

it('melewati tengah malam WIB', () => {
  const ci = { id: 'c1', barberId: 'A', at: new Date('2026-12-04T23:50:00+07:00') }
  const tx = { id: 't1', barberId: 'A', at: new Date('2026-12-05T00:20:00+07:00') }
  expect(matchCheckIns([ci], [tx]).pairs.get('c1')).toBe('t1')
})

it('dailyGap per hari WIB', () => {
  const g = dailyGap([c('c1', 'B', '09:00'), c('c2', 'B', '10:00'), c('c3', 'B', '11:00')],
    [c('t1', 'B', '09:10'), c('t2', 'B', '10:10'), { id: 't3', barberId: 'B', at: new Date('2026-12-03T23:59:00+07:00') }], '2026-12-04')
  expect(g).toEqual([{ barberId: 'B', checkIns: 3, transactions: 2, gap: 1 }])
})
