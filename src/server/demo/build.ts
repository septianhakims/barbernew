// Pembangun data demo: fungsi murni (tanpa I/O), deterministik per (now, seed, idPrefix).
import { computeShares, qrisFee } from '@/domain/money'
import { computeSettlement } from '@/domain/payout'
import { weekOf, wibDayKey, wibDayRange } from '@/domain/time'

const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR
const DAYS_BACK = 30
/** Nomor pelanggan langganan di data demo (≥10 stempel terverifikasi). */
export const REGULAR_PHONE = '081234567890'

export type ShopRow = { id: string; name: string; createdAt: Date; lastActiveAt: Date; creatorIpHash: string; stampsForFree: number }
export type BarberRow = { id: string; shopId: string; name: string; photoUrl: string | null; sharePct: number; active: boolean }
export type ServiceRow = { id: string; shopId: string; name: string; priceRp: number; isHaircut: boolean; active: boolean }
export type CustomerRow = { id: string; shopId: string; phone: string }
export type CheckInRow = { id: string; shopId: string; customerId: string; barberId: string; at: Date; ipHash: string }
export type TransactionRow = {
  id: string
  shopId: string
  barberId: string
  status: 'PAID'
  paymentMethod: 'QRIS' | 'CASH'
  grossRp: number
  discountRp: number
  totalRp: number
  barberSharePct: number
  barberShareRp: number
  ownerShareRp: number
  feeRp: number
  qrString: string | null
  expiresAt: Date | null
  paidAt: Date
  createdAt: Date
}
export type LineRow = { id: string; shopId: string; transactionId: string; serviceId: string; name: string; priceRp: number; discountRp: number }
export type LedgerRow = {
  id: string
  shopId: string
  barberId: string
  account: 'SHARE' | 'CASH'
  kind: 'TX_SHARE' | 'TX_CASH' | 'CASH_DEPOSIT' | 'SETTLEMENT'
  amountRp: number
  effectiveAt: Date
  transactionId: string | null
  periodCloseId: string | null
  createdAt: Date
}
export type PeriodCloseRow = { id: string; shopId: string; start: Date; end: Date; closedAt: Date }
export type PeriodCloseLineRow = {
  id: string
  shopId: string
  periodCloseId: string
  barberId: string
  shareRp: number
  cashHeldRp: number
  payoutRp: number
  debtRp: number
  paidAt: Date | null
}

export type DemoData = {
  shop: ShopRow
  barbers: { andi: BarberRow; budi: BarberRow; candra: BarberRow }
  barberRows: BarberRow[]
  services: ServiceRow[]
  customers: CustomerRow[]
  checkIns: CheckInRow[]
  transactions: TransactionRow[]
  lines: LineRow[]
  ledger: LedgerRow[]
  periodCloses: PeriodCloseRow[]
  periodCloseLines: PeriodCloseLineRow[]
  regularPhone: string
}

/** mulberry32 */
function rngFrom(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function buildDemoData(now: Date, seed: number, idPrefix = `d${seed}`, mdrPercent = 0.7): DemoData {
  const rnd = rngFrom(seed)
  const int = (lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1))
  let counter = 0
  const id = (kind: string) => `${idPrefix}${kind}${(counter++).toString(36)}`

  const shop: ShopRow = {
    id: id('s'),
    name: 'Barbershop Demo',
    createdAt: now,
    lastActiveAt: now,
    creatorIpHash: '',
    stampsForFree: 10,
  }
  const shopId = shop.id
  const barber = (name: string): BarberRow => ({ id: id('b'), shopId, name, photoUrl: null, sharePct: 40, active: true })
  const barbers = { andi: barber('Andi'), budi: barber('Budi'), candra: barber('Candra') }
  const barberRows = [barbers.andi, barbers.budi, barbers.candra]

  const service = (name: string, priceRp: number, isHaircut: boolean): ServiceRow => ({
    id: id('v'),
    shopId,
    name,
    priceRp,
    isHaircut,
    active: true,
  })
  const potong = service('Potong rambut', 50000, true)
  const keramas = service('Potong + keramas', 65000, true)
  const jenggot = service('Cukur jenggot', 25000, false)
  const coloring = service('Hair coloring', 150000, false)
  const services = [potong, keramas, jenggot, coloring]
  const pickServices = (): ServiceRow[] => {
    const r = rnd()
    if (r < 0.45) return [potong]
    if (r < 0.7) return [keramas]
    if (r < 0.9) return [potong, jenggot]
    return [potong, coloring]
  }

  // Pelanggan
  const customers: CustomerRow[] = []
  const byPhone = new Map<string, CustomerRow>()
  const checkInTimes = new Map<string, number[]>()
  const customerFor = (phone: string) => {
    let c = byPhone.get(phone)
    if (!c) {
      c = { id: id('c'), shopId, phone }
      customers.push(c)
      byPhone.set(phone, c)
    }
    return c
  }
  const randomPhone = () => `08${int(11, 59)}${String(int(0, 99999999)).padStart(8, '0')}`
  const pool = Array.from({ length: 150 }, randomPhone)
  const regularPhone = REGULAR_PHONE
  customerFor(regularPhone)

  const checkIns: CheckInRow[] = []
  const addCheckIn = (barberId: string, at: number, phone?: string) => {
    // Satu nomor maksimal sekali per 3 jam (check-in tidak dibuat berurutan waktu, jadi cek semua).
    const clashes = (p: string) => (checkInTimes.get(p) ?? []).some((t) => Math.abs(t - at) < 3 * HOUR)
    let p = phone ?? pool[int(0, pool.length - 1)]
    for (let tries = 0; clashes(p); tries++) {
      if (phone) return
      p = tries < 5 ? pool[int(0, pool.length - 1)] : randomPhone()
    }
    checkInTimes.set(p, [...(checkInTimes.get(p) ?? []), at])
    checkIns.push({ id: id('k'), shopId, customerId: customerFor(p).id, barberId, at: new Date(at), ipHash: 'demo' })
  }

  const transactions: TransactionRow[] = []
  const lines: LineRow[] = []
  const ledger: LedgerRow[] = []
  const addLedger = (e: Omit<LedgerRow, 'id' | 'shopId' | 'createdAt' | 'transactionId' | 'periodCloseId'> & { transactionId?: string; periodCloseId?: string }) => {
    if (e.amountRp === 0) return
    ledger.push({
      id: id('l'),
      shopId,
      transactionId: null,
      periodCloseId: null,
      ...e,
      createdAt: e.effectiveAt,
    })
  }

  const addTransaction = (b: BarberRow, at: number, svc: ServiceRow[]) => {
    const isQris = rnd() < 0.6
    const shares = computeShares({ lines: svc.map((s) => ({ serviceId: s.id, name: s.name, priceRp: s.priceRp })), discountRp: 0, barberPct: b.sharePct })
    const paidAt = isQris ? Math.min(at + int(1, 3) * MIN, +now) : at
    const tx: TransactionRow = {
      id: id('t'),
      shopId,
      barberId: b.id,
      status: 'PAID',
      paymentMethod: isQris ? 'QRIS' : 'CASH',
      grossRp: shares.grossRp,
      discountRp: 0,
      totalRp: shares.totalRp,
      barberSharePct: b.sharePct,
      barberShareRp: shares.barberShareRp,
      ownerShareRp: shares.ownerShareRp,
      feeRp: isQris ? qrisFee(shares.totalRp, mdrPercent) : 0,
      qrString: isQris ? `DEMO-QRIS-${idPrefix}` : null,
      expiresAt: isQris ? new Date(at + 15 * MIN) : null,
      paidAt: new Date(paidAt),
      createdAt: new Date(at),
    }
    transactions.push(tx)
    for (const s of svc) {
      lines.push({ id: id('n'), shopId, transactionId: tx.id, serviceId: s.id, name: s.name, priceRp: s.priceRp, discountRp: 0 })
    }
    addLedger({ barberId: b.id, account: 'SHARE', kind: 'TX_SHARE', amountRp: tx.barberShareRp, effectiveAt: tx.paidAt, transactionId: tx.id })
    if (!isQris) addLedger({ barberId: b.id, account: 'CASH', kind: 'TX_CASH', amountRp: tx.totalRp, effectiveAt: tx.paidAt, transactionId: tx.id })
  }

  // Hari-hari: 29 hari lalu sampai hari ini.
  const todayKey = wibDayKey(now)
  const today = wibDayRange(todayKey)
  const regularDays = new Set(Array.from({ length: 12 }, (_, k) => DAYS_BACK - 1 - 2 * k)) // 12 kunjungan, selang 2 hari
  for (let d = DAYS_BACK - 1; d >= 0; d--) {
    const dayStart = +today.start - d * DAY
    let open = dayStart + 10 * HOUR
    let close = dayStart + 21 * HOUR
    if (d === 0) {
      // Hari ini: sampai `now`. Kalau belum jam 12.00 WIB, pakai jendela 6 jam terakhir supaya hari ini tetap berisi.
      close = +now - MIN
      if (+now < dayStart + 12 * HOUR) open = Math.max(dayStart + 30 * MIN, +now - 6 * HOUR)
      if (close - open < 30 * MIN) continue
    }
    for (const b of barberRows) {
      const n = int(6, 12)
      const times = Array.from({ length: n }, () => open + Math.floor(rnd() * (close - open))).sort((x, y) => x - y)
      for (const t of times) {
        const checkInRate = b === barbers.budi ? 1 : 0.5
        if (rnd() < checkInRate) addCheckIn(b.id, Math.max(t - int(0, 15) * MIN, open - 15 * MIN))
        addTransaction(b, t, pickServices())
      }
      if (b === barbers.budi) {
        // Tunai tidak dicatat: pelanggan check-in tapi tidak ada transaksi.
        const ghosts = int(2, 3)
        for (let g = 0; g < ghosts; g++) addCheckIn(b.id, open + Math.floor(rnd() * (close - open)))
      }
    }
    if (regularDays.has(d) && d > 0) {
      const t = dayStart + int(11, 19) * HOUR
      addCheckIn(barbers.andi.id, t - 5 * MIN, regularPhone)
      addTransaction(barbers.andi, t, [potong])
    }
  }

  // Penutupan mingguan + setoran tunai, berurutan dari minggu terlama.
  const balanceAt = (barberId: string, account: 'SHARE' | 'CASH', asOf: number) =>
    ledger.filter((e) => e.barberId === barberId && e.account === account && +e.effectiveAt < asOf).reduce((s, e) => s + e.amountRp, 0)
  const periodCloses: PeriodCloseRow[] = []
  const periodCloseLines: PeriodCloseLineRow[] = []
  const currentWeek = weekOf(now)
  const firstDay = +today.start - (DAYS_BACK - 1) * DAY
  for (let ws = +weekOf(new Date(firstDay)).start; ws < +currentWeek.start; ws += 7 * DAY) {
    const { start, end } = weekOf(new Date(ws))
    const depositAt = +start + 5 * DAY + 21 * HOUR + 30 * MIN // Sabtu 21:30 WIB
    if (depositAt >= firstDay) {
      for (const b of barberRows) {
        const cash = balanceAt(b.id, 'CASH', depositAt)
        const amount = Math.floor((cash * 0.7) / 1000) * 1000
        if (amount > 0) addLedger({ barberId: b.id, account: 'CASH', kind: 'CASH_DEPOSIT', amountRp: -amount, effectiveAt: new Date(depositAt) })
      }
    }
    const close: PeriodCloseRow = { id: id('p'), shopId, start, end, closedAt: new Date(+end + HOUR) }
    periodCloses.push(close)
    for (const b of barberRows) {
      const shareRp = balanceAt(b.id, 'SHARE', +end)
      const cashRp = balanceAt(b.id, 'CASH', +end)
      const s = computeSettlement(shareRp, cashRp)
      periodCloseLines.push({
        id: id('q'),
        shopId,
        periodCloseId: close.id,
        barberId: b.id,
        shareRp,
        cashHeldRp: cashRp,
        payoutRp: s.payoutRp,
        debtRp: s.debtRp,
        paidAt: new Date(+end + 3 * HOUR),
      })
      addLedger({ barberId: b.id, account: 'SHARE', kind: 'SETTLEMENT', amountRp: s.shareSettleRp, effectiveAt: end, periodCloseId: close.id })
      addLedger({ barberId: b.id, account: 'CASH', kind: 'SETTLEMENT', amountRp: s.cashSettleRp, effectiveAt: end, periodCloseId: close.id })
    }
  }

  return {
    shop,
    barbers,
    barberRows,
    services,
    customers,
    checkIns,
    transactions,
    lines,
    ledger,
    periodCloses,
    periodCloseLines,
    regularPhone,
  }
}
