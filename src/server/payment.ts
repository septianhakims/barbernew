import { createHash, timingSafeEqual } from 'node:crypto'
import { mapMidtransStatus } from '@/domain/transaction'
import { prisma } from './db'
import { audit } from './audit'
import { failPending, markPaid } from './transactions'

export interface QrisGateway {
  createQrisCharge(o: { orderId: string; amountRp: number; expiryMinutes: number }): Promise<{ qrString: string }>
}

/** Gateway palsu untuk demo tanpa akun Midtrans dan untuk tes. */
export const fakeGateway: QrisGateway = {
  async createQrisCharge(o) {
    return { qrString: 'DEMO-QRIS-' + o.orderId }
  },
}

function midtransBase(): string {
  return process.env.MIDTRANS_IS_PRODUCTION === 'true' ? 'https://api.midtrans.com' : 'https://api.sandbox.midtrans.com'
}

export function midtransGateway(key: string): QrisGateway {
  return {
    async createQrisCharge(o) {
      const res = await fetch(`${midtransBase()}/v2/charge`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: 'Basic ' + Buffer.from(key + ':').toString('base64'),
        },
        body: JSON.stringify({
          payment_type: 'qris',
          transaction_details: { order_id: o.orderId, gross_amount: o.amountRp },
          qris: { acquirer: 'gopay' },
          custom_expiry: { expiry_duration: o.expiryMinutes, unit: 'minute' },
        }),
      })
      const body = (await res.json().catch(() => ({}))) as { qr_string?: string; status_message?: string }
      if (!res.ok || !body.qr_string) {
        throw new Error(`Midtrans charge gagal (${res.status}): ${body.status_message ?? 'tanpa qr_string'}`)
      }
      return { qrString: body.qr_string }
    },
  }
}

export function getGateway(): QrisGateway {
  const key = process.env.MIDTRANS_SERVER_KEY?.trim()
  return key ? midtransGateway(key) : fakeGateway
}

export type MidtransNotification = {
  order_id: string
  status_code: string
  gross_amount: string
  transaction_status: string
  signature_key: string
}

export function serverKey(): string {
  return process.env.MIDTRANS_SERVER_KEY?.trim() || 'demo-server-key'
}

function signatureFor(n: Pick<MidtransNotification, 'order_id' | 'status_code' | 'gross_amount'>, key: string) {
  return createHash('sha512').update(n.order_id + n.status_code + n.gross_amount + key).digest('hex')
}

export function verifyMidtransSignature(n: MidtransNotification, key: string): boolean {
  if (typeof n.signature_key !== 'string') return false
  const expected = Buffer.from(signatureFor(n, key))
  const given = Buffer.from(n.signature_key)
  return expected.length === given.length && timingSafeEqual(expected, given)
}

/**
 * Terapkan notifikasi Midtrans (signature sudah diverifikasi pemanggil).
 * Idempoten: status final tidak pernah berubah, ledger tidak pernah dobel.
 */
export async function handleMidtransNotification(n: MidtransNotification, now: Date): Promise<'applied' | 'ignored'> {
  const target = mapMidtransStatus(n.transaction_status)
  if (!target) return 'ignored'
  const tx = await prisma.transaction.findUnique({ where: { id: n.order_id } })
  if (!tx || tx.paymentMethod !== 'QRIS') return 'ignored'
  if (Number(n.gross_amount) !== tx.totalRp) return 'ignored'

  if (target === 'PAID') {
    const changed = await prisma.$transaction((db) => markPaid(db, tx.id, now))
    if (changed) return 'applied'
    // Uang sudah masuk di Midtrans tapi transaksi sudah final (mis. kedaluwarsa lokal). Status tidak diubah,
    // tapi dicatat supaya pemilik bisa menindaklanjuti.
    const fresh = await prisma.transaction.findUniqueOrThrow({ where: { id: tx.id }, select: { status: true } })
    if (fresh.status === 'EXPIRED' || fresh.status === 'CANCELLED') {
      const seen = await prisma.auditLog.count({ where: { shopId: tx.shopId, action: 'LATE_SETTLEMENT', entityId: tx.id } })
      if (!seen) {
        await audit(prisma, {
          shopId: tx.shopId,
          actor: 'MIDTRANS',
          action: 'LATE_SETTLEMENT',
          entityId: tx.id,
          data: { totalRp: tx.totalRp, status: fresh.status },
          at: now,
        })
      }
    }
    return 'ignored'
  }
  if (target === 'EXPIRED' || target === 'CANCELLED') {
    const changed = await prisma.$transaction((db) => failPending(db, tx.id, target))
    return changed ? 'applied' : 'ignored'
  }
  return 'ignored'
}

/** Notifikasi settlement palsu bertanda tangan, untuk tombol "Simulasikan pembayaran". */
export function buildSimulatedSettlement(tx: { id: string; totalRp: number }): MidtransNotification {
  const base = { order_id: tx.id, status_code: '200', gross_amount: `${tx.totalRp}.00` }
  return { ...base, transaction_status: 'settlement', signature_key: signatureFor(base, serverKey()) }
}
