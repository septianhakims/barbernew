import { wibDayKey } from './time'

export type Ref = { id: string; barberId: string; at: Date }

/**
 * Greedy: pasangan dengan selisih waktu terdekat diambil dulu.
 * Kandidat: barber sama dan |dt| <= jendela (inklusif). Urutan deterministik: |dt|, lalu c.at, lalu t.at.
 */
export function matchCheckIns(checkIns: Ref[], txs: Ref[], windowMinutes = 90) {
  const windowMs = windowMinutes * 60_000
  const candidates: { c: Ref; t: Ref; dt: number }[] = []
  for (const c of checkIns) {
    for (const t of txs) {
      if (c.barberId !== t.barberId) continue
      const dt = Math.abs(c.at.getTime() - t.at.getTime())
      if (dt <= windowMs) candidates.push({ c, t, dt })
    }
  }
  candidates.sort(
    (a, b) =>
      a.dt - b.dt ||
      a.c.at.getTime() - b.c.at.getTime() ||
      a.t.at.getTime() - b.t.at.getTime() ||
      (a.c.id < b.c.id ? -1 : a.c.id > b.c.id ? 1 : 0) ||
      (a.t.id < b.t.id ? -1 : a.t.id > b.t.id ? 1 : 0),
  )
  const pairs = new Map<string, string>()
  const usedTx = new Set<string>()
  for (const { c, t } of candidates) {
    if (pairs.has(c.id) || usedTx.has(t.id)) continue
    pairs.set(c.id, t.id)
    usedTx.add(t.id)
  }
  const unmatchedCheckInIds = checkIns.filter((c) => !pairs.has(c.id)).map((c) => c.id)
  return { pairs, unmatchedCheckInIds }
}

/** Selisih harian per barber pada hari WIB tertentu: gap = check-in − transaksi. */
export function dailyGap(checkIns: Ref[], txs: Ref[], dayKey: string) {
  const rows = new Map<string, { barberId: string; checkIns: number; transactions: number; gap: number }>()
  const row = (barberId: string) => {
    let r = rows.get(barberId)
    if (!r) rows.set(barberId, (r = { barberId, checkIns: 0, transactions: 0, gap: 0 }))
    return r
  }
  for (const c of checkIns) if (wibDayKey(c.at) === dayKey) row(c.barberId).checkIns++
  for (const t of txs) if (wibDayKey(t.at) === dayKey) row(t.barberId).transactions++
  return [...rows.values()]
    .map((r) => ({ ...r, gap: r.checkIns - r.transactions }))
    .sort((a, b) => (a.barberId < b.barberId ? -1 : a.barberId > b.barberId ? 1 : 0))
}
