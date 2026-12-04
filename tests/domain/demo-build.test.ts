import { describe, expect, it } from 'vitest'
import { matchCheckIns, dailyGap, type Ref } from '@/domain/matching'
import { weekOf, wibDayKey } from '@/domain/time'
import { buildDemoData } from '@/server/demo/build'

const now = new Date('2026-12-04T08:00:00Z') // 15:00 WIB
const refsOf = (rows: { id: string; barberId: string; at?: Date; paidAt?: Date | null; createdAt?: Date }[]): Ref[] =>
  rows.map((r) => ({ id: r.id, barberId: r.barberId, at: (r.at ?? r.paidAt ?? r.createdAt)! }))

it('deterministik', () => expect(buildDemoData(now, 1)).toEqual(buildDemoData(now, 1)))

it('id unik per prefix', () => {
  const a = buildDemoData(now, 1, 'a')
  const b = buildDemoData(now, 1, 'b')
  const ids = (d: typeof a) => [d.shop.id, ...d.transactions.map((t) => t.id), ...d.checkIns.map((c) => c.id)]
  expect(new Set([...ids(a), ...ids(b)]).size).toBe(ids(a).length * 2)
})

it('Budi punya check-in tanpa pasangan hari ini, Andi & Candra tidak', () => {
  const d = buildDemoData(now, 1)
  const gaps = dailyGap(refsOf(d.checkIns), refsOf(d.transactions.filter((t) => t.status === 'PAID')), '2026-12-04')
  expect(gaps.find((g) => g.barberId === d.barbers.budi.id)!.gap).toBeGreaterThanOrEqual(2)
  expect(gaps.filter((g) => g.barberId !== d.barbers.budi.id).every((g) => g.gap <= 0)).toBe(true)
})

it('Budi punya selisih setiap hari', () => {
  const d = buildDemoData(now, 2)
  const paid = refsOf(d.transactions.filter((t) => t.status === 'PAID'))
  const days = new Set(d.transactions.map((t) => wibDayKey(t.createdAt)))
  expect(days.size).toBe(30)
  for (const day of days) {
    const g = dailyGap(refsOf(d.checkIns), paid, day).find((x) => x.barberId === d.barbers.budi.id)!
    expect(g.gap).toBeGreaterThanOrEqual(2)
  }
})

it('transaksi hari ini tidak melewati now; 6–12 per barber per hari', () => {
  const d = buildDemoData(now, 1)
  expect(d.transactions.every((t) => t.createdAt <= now && (t.paidAt ?? t.createdAt) <= now)).toBe(true)
  expect(d.checkIns.every((c) => c.at <= now)).toBe(true)
  const perDay = new Map<string, number>()
  for (const t of d.transactions) {
    const k = `${t.barberId}|${wibDayKey(t.createdAt)}`
    perDay.set(k, (perDay.get(k) ?? 0) + 1)
  }
  const pastDays = [...perDay].filter(([k]) => !k.endsWith('2026-12-04'))
  expect(pastDays.every(([, n]) => n >= 6 && n <= 13)).toBe(true) // +1 untuk kunjungan langganan
})

it('ledger konsisten: saldo setelah settlement minggu lalu = 0 sebelum minggu berjalan', () => {
  const d = buildDemoData(now, 1)
  const current = weekOf(now).start
  const lastClose = [...d.periodCloses].sort((a, b) => +b.start - +a.start)[0]
  expect(lastClose.end).toEqual(current)
  for (const b of Object.values(d.barbers)) {
    const sum = (acc: 'SHARE' | 'CASH') =>
      d.ledger.filter((e) => e.barberId === b.id && e.account === acc && e.effectiveAt <= current).reduce((s, e) => s + e.amountRp, 0)
    const line = d.periodCloseLines.find((l) => l.periodCloseId === lastClose.id && l.barberId === b.id)!
    expect(sum('CASH')).toBe(0)
    expect(sum('SHARE') + line.debtRp).toBe(0)
  }
  expect(d.ledger.some((e) => e.kind === 'CASH_DEPOSIT')).toBe(true)
  expect(d.periodCloses.length).toBeGreaterThanOrEqual(4)
})

it('ledger cocok dengan transaksi', () => {
  const d = buildDemoData(now, 3)
  const paid = d.transactions.filter((t) => t.status === 'PAID')
  const txShare = d.ledger.filter((e) => e.kind === 'TX_SHARE').reduce((s, e) => s + e.amountRp, 0)
  expect(txShare).toBe(paid.reduce((s, t) => s + t.barberShareRp, 0))
  const txCash = d.ledger.filter((e) => e.kind === 'TX_CASH').reduce((s, e) => s + e.amountRp, 0)
  expect(txCash).toBe(paid.filter((t) => t.paymentMethod === 'CASH').reduce((s, t) => s + t.totalRp, 0))
  expect(paid.filter((t) => t.paymentMethod === 'QRIS').every((t) => t.feeRp > 0)).toBe(true)
})

describe('pelanggan langganan', () => {
  it('ada pelanggan dengan ≥10 check-in terverifikasi', () => {
    const d = buildDemoData(now, 1)
    const { pairs } = matchCheckIns(refsOf(d.checkIns), refsOf(d.transactions.filter((t) => t.status === 'PAID')))
    const regular = d.customers.find((c) => c.phone === d.regularPhone)!
    const verified = d.checkIns.filter((c) => c.customerId === regular.id && pairs.has(c.id)).length
    expect(verified).toBeGreaterThanOrEqual(10)
  })

  it('tidak ada nomor yang check-in dua kali dalam 3 jam', () => {
    const d = buildDemoData(now, 1)
    const byCustomer = new Map<string, number[]>()
    for (const c of d.checkIns) byCustomer.set(c.customerId, [...(byCustomer.get(c.customerId) ?? []), +c.at])
    for (const times of byCustomer.values()) {
      times.sort((a, b) => a - b)
      for (let i = 1; i < times.length; i++) expect(times[i] - times[i - 1]).toBeGreaterThanOrEqual(3 * 3600e3)
    }
  })
})

it('sebelum jam buka (07:00 WIB) tetap ada data hari ini dengan selisih Budi', () => {
  const early = new Date('2026-12-04T00:00:00Z')
  const d = buildDemoData(early, 1)
  const gaps = dailyGap(refsOf(d.checkIns), refsOf(d.transactions.filter((t) => t.status === 'PAID')), '2026-12-04')
  expect(gaps.find((g) => g.barberId === d.barbers.budi.id)!.gap).toBeGreaterThanOrEqual(2)
})
