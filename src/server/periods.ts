import { computeSettlement } from '@/domain/payout'
import { weekOf } from '@/domain/time'
import { audit } from './audit'
import { prisma } from './db'
import { DomainError } from './errors'
import { appendLedger, getBalances, type Balance } from './ledger'

const WEEK_MS = 7 * 24 * 3600_000
const MAX_CLOSED_LISTED = 8

export async function recordCashDeposit(i: { shopId: string; barberId: string; amountRp: number; now: Date }): Promise<void> {
  if (!Number.isInteger(i.amountRp) || i.amountRp <= 0) throw new DomainError('INVALID_AMOUNT')
  await prisma.$transaction(async (db) => {
    const barber = await db.barber.findFirst({ where: { id: i.barberId, shopId: i.shopId } })
    if (!barber) throw new DomainError('NOT_FOUND')
    const balance = (await getBalances(i.shopId, new Date(+i.now + 1), db)).get(i.barberId)
    if (!balance || i.amountRp > balance.cashRp) throw new DomainError('EXCEEDS_BALANCE')
    await appendLedger(db, [
      { shopId: i.shopId, barberId: i.barberId, account: 'CASH', kind: 'CASH_DEPOSIT', amountRp: -i.amountRp, effectiveAt: i.now },
    ])
    await audit(db, {
      shopId: i.shopId,
      actor: 'OWNER',
      action: 'CASH_DEPOSIT',
      entityId: i.barberId,
      data: { amountRp: i.amountRp },
    })
  })
}

export async function closePeriod(i: { shopId: string; weekStart: Date; now: Date }): Promise<{ id: string }> {
  const { start, end } = weekOf(i.weekStart)
  if (i.now < end) throw new DomainError('NOT_ENDED')

  return prisma.$transaction(async (db) => {
    const existing = await db.periodClose.findUnique({ where: { shopId_start: { shopId: i.shopId, start } } })
    if (existing) throw new DomainError('ALREADY_CLOSED')
    const last = await db.periodClose.findFirst({ where: { shopId: i.shopId }, orderBy: { start: 'desc' } })
    if (last && +last.end !== +start) throw new DomainError('PREVIOUS_OPEN')

    const balances = await getBalances(i.shopId, end, db)
    const close = await db.periodClose.create({ data: { shopId: i.shopId, start, end, closedAt: i.now } })
    const lines = [...balances].map(([barberId, b]) => ({ barberId, b, s: computeSettlement(b.shareRp, b.cashRp) }))

    await db.periodCloseLine.createMany({
      data: lines.map(({ barberId, b, s }) => ({
        shopId: i.shopId,
        periodCloseId: close.id,
        barberId,
        shareRp: b.shareRp,
        cashHeldRp: b.cashRp,
        payoutRp: s.payoutRp,
        debtRp: s.debtRp,
      })),
    })
    await appendLedger(
      db,
      lines.flatMap(({ barberId, s }) => [
        { shopId: i.shopId, barberId, account: 'SHARE' as const, kind: 'SETTLEMENT' as const, amountRp: s.shareSettleRp, effectiveAt: end, periodCloseId: close.id },
        { shopId: i.shopId, barberId, account: 'CASH' as const, kind: 'SETTLEMENT' as const, amountRp: s.cashSettleRp, effectiveAt: end, periodCloseId: close.id },
      ]),
    )
    await audit(db, {
      shopId: i.shopId,
      actor: 'OWNER',
      action: 'PERIOD_CLOSE',
      entityId: close.id,
      data: { start: start.toISOString(), end: end.toISOString() },
    })
    return { id: close.id }
  })
}

export async function markPeriodLinePaid(i: { shopId: string; lineId: string; now: Date }): Promise<void> {
  const { count } = await prisma.periodCloseLine.updateMany({
    where: { id: i.lineId, shopId: i.shopId },
    data: { paidAt: i.now },
  })
  if (count === 0) throw new DomainError('NOT_FOUND')
  await audit(prisma, { shopId: i.shopId, actor: 'OWNER', action: 'PERIOD_LINE_PAID', entityId: i.lineId })
}

export type PeriodLine = {
  barberId: string
  name: string
  shareRp: number
  cashHeldRp: number
  payoutRp: number
  debtRp: number
  paidAt: Date | null
}

export type Period = { start: Date; end: Date; closed: boolean; closeId?: string; lines: PeriodLine[] }

function provisionalLines(barbers: { id: string; name: string }[], balances: Map<string, Balance>): PeriodLine[] {
  return barbers.map((b) => {
    const bal = balances.get(b.id) ?? { shareRp: 0, cashRp: 0 }
    const s = computeSettlement(bal.shareRp, bal.cashRp)
    return { barberId: b.id, name: b.name, shareRp: bal.shareRp, cashHeldRp: bal.cashRp, payoutRp: s.payoutRp, debtRp: s.debtRp, paidAt: null }
  })
}

/**
 * Minggu berjalan (angka sementara), minggu yang sudah berakhir tapi belum ditutup,
 * lalu 8 penutupan terakhir. Urutan terbaru dulu.
 */
export async function listPeriods(shopId: string, now: Date): Promise<Period[]> {
  const barbers = await prisma.barber.findMany({ where: { shopId }, select: { id: true, name: true }, orderBy: { name: 'asc' } })
  const names = new Map(barbers.map((b) => [b.id, b.name]))
  const current = weekOf(now)
  const periods: Period[] = [
    { ...current, closed: false, lines: provisionalLines(barbers, await getBalances(shopId, now)) },
  ]

  const closes = await prisma.periodClose.findMany({
    where: { shopId },
    orderBy: { start: 'desc' },
    take: MAX_CLOSED_LISTED,
    include: { lines: true },
  })

  // Minggu yang sudah berakhir tapi belum ditutup.
  let openFrom: Date | null = closes[0]?.end ?? null
  if (!openFrom) {
    const first = await prisma.ledgerEntry.findFirst({ where: { shopId }, orderBy: { effectiveAt: 'asc' } })
    openFrom = first ? weekOf(first.effectiveAt).start : null
  }
  if (openFrom) {
    const open: Period[] = []
    for (let s = +openFrom; s < +current.start && open.length < MAX_CLOSED_LISTED; s += WEEK_MS) {
      const w = weekOf(new Date(s))
      open.push({ ...w, closed: false, lines: provisionalLines(barbers, await getBalances(shopId, w.end)) })
    }
    periods.push(...open.reverse())
  }

  for (const c of closes) {
    periods.push({
      start: c.start,
      end: c.end,
      closed: true,
      closeId: c.id,
      lines: c.lines
        .map((l) => ({
          barberId: l.barberId,
          name: names.get(l.barberId) ?? '-',
          shareRp: l.shareRp,
          cashHeldRp: l.cashHeldRp,
          payoutRp: l.payoutRp,
          debtRp: l.debtRp,
          paidAt: l.paidAt,
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    })
  }
  return periods
}
