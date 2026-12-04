'use server'

import { redirect } from 'next/navigation'
import { prisma } from '@/server/db'
import { DomainError } from '@/server/errors'
import { buildSimulatedSettlement, handleMidtransNotification } from '@/server/payment'
import { getSession, requireRole } from '@/server/session'
import { createTransaction } from '@/server/transactions'
import { errorMessage } from '@/lib/messages'

export type NewTxState = { error?: string }

export async function createTxAction(_prev: NewTxState, formData: FormData): Promise<NewTxState> {
  const { shopId, barberId } = await requireRole('BARBER')
  const serviceIds = formData.getAll('serviceId').map(String)
  const paymentMethod = formData.get('paymentMethod') === 'QRIS' ? 'QRIS' : 'CASH'
  const redeemCode = String(formData.get('redeemCode') ?? '').trim() || undefined
  let id: string
  try {
    const t = await createTransaction({ shopId, barberId: barberId!, serviceIds, paymentMethod, redeemCode, now: new Date() })
    id = t.id
  } catch (e) {
    if (e instanceof DomainError) return { error: errorMessage(e.code) }
    throw e
  }
  redirect(`/barber/transaksi/${id}`)
}

/** Demo: kirim notifikasi settlement bertanda tangan ke handler yang sama dengan webhook Midtrans. */
export async function simulatePaymentAction(txId: string): Promise<void> {
  if (process.env.MIDTRANS_IS_PRODUCTION === 'true') return
  const { shopId, barberId } = await requireRole('BARBER')
  const tx = await prisma.transaction.findFirst({ where: { id: txId, shopId, barberId } })
  if (!tx || tx.status !== 'PENDING') return
  await handleMidtransNotification(buildSimulatedSettlement(tx), new Date())
}

/** Demo: ganti barber yang sedang dipakai. */
export async function switchBarberAction(formData: FormData): Promise<void> {
  const { shopId } = await requireRole('BARBER')
  const barberId = String(formData.get('barberId') ?? '')
  const barber = await prisma.barber.findFirst({ where: { id: barberId, shopId, active: true } })
  if (barber) {
    const s = await getSession()
    s.barberId = barber.id
    await s.save()
  }
  redirect('/barber')
}
