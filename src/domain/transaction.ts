export type TxStatus = 'PENDING' | 'PAID' | 'EXPIRED' | 'CANCELLED' | 'VOIDED'
export type PaymentMethod = 'QRIS' | 'CASH' | 'NONE'

const transitions: Record<TxStatus, TxStatus[]> = {
  PENDING: ['PAID', 'EXPIRED', 'CANCELLED'],
  PAID: ['VOIDED'],
  EXPIRED: [],
  CANCELLED: [],
  VOIDED: [],
}

export function canTransition(from: TxStatus, to: TxStatus): boolean {
  return transitions[from].includes(to)
}

export function mapMidtransStatus(s: string): TxStatus | null {
  switch (s) {
    case 'settlement':
    case 'capture':
      return 'PAID'
    case 'expire':
      return 'EXPIRED'
    case 'cancel':
    case 'deny':
      return 'CANCELLED'
    default:
      return null
  }
}
