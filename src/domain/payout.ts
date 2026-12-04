const z = (n: number) => (n === 0 ? 0 : n) // normalisasi -0

/**
 * S = saldo SHARE, C = saldo CASH (tunai dipegang barber).
 * Payout = S − C kalau positif, kalau negatif jadi utang yang terbawa sebagai saldo SHARE negatif.
 */
export function computeSettlement(shareRp: number, cashRp: number) {
  const payoutRp = Math.max(shareRp - cashRp, 0)
  const debtRp = Math.max(cashRp - shareRp, 0)
  return {
    payoutRp,
    debtRp,
    shareSettleRp: z(-(payoutRp + cashRp)),
    cashSettleRp: z(-cashRp),
  }
}
