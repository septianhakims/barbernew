import type { LedgerKind, Prisma } from '@/generated/prisma/client'
import { prisma } from './db'

export type LedgerInput = {
  shopId: string
  barberId: string
  account: 'SHARE' | 'CASH'
  kind: LedgerKind
  amountRp: number
  effectiveAt: Date
  transactionId?: string
  periodCloseId?: string
}

export type Balance = { shareRp: number; cashRp: number }

/** Ledger hanya ditambah. Entri bernilai 0 dilewati. */
export async function appendLedger(db: Prisma.TransactionClient, entries: LedgerInput[]): Promise<void> {
  const data = entries.filter((e) => e.amountRp !== 0)
  if (data.length) await db.ledgerEntry.createMany({ data })
}

/** Saldo per barber = Σ entri dengan effectiveAt < asOf. Semua barber shop selalu ada di map. */
export async function getBalances(
  shopId: string,
  asOf: Date,
  db: Prisma.TransactionClient = prisma,
): Promise<Map<string, Balance>> {
  const [barbers, sums] = await Promise.all([
    db.barber.findMany({ where: { shopId }, select: { id: true }, orderBy: { name: 'asc' } }),
    db.ledgerEntry.groupBy({
      by: ['barberId', 'account'],
      where: { shopId, effectiveAt: { lt: asOf } },
      _sum: { amountRp: true },
    }),
  ])
  const map = new Map<string, Balance>(barbers.map((b) => [b.id, { shareRp: 0, cashRp: 0 }]))
  for (const s of sums) {
    const bal = map.get(s.barberId) ?? { shareRp: 0, cashRp: 0 }
    const v = s._sum.amountRp ?? 0
    if (s.account === 'SHARE') bal.shareRp += v
    else bal.cashRp += v
    map.set(s.barberId, bal)
  }
  return map
}
