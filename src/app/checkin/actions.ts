'use server'

import { headers } from 'next/headers'
import { errorMessage } from '@/lib/messages'
import { createCheckIn, requestRedemption, type StampStatus } from '@/server/checkins'
import { prisma } from '@/server/db'
import { ipHashFromHeaders, requireRole } from '@/server/session'

export type CheckInState = {
  error?: string
  phone?: string
  barberId?: string
  status?: StampStatus
  redeem?: { code: string; expiresAt: string; barberName: string }
}

export async function checkInAction(_prev: CheckInState, formData: FormData): Promise<CheckInState> {
  const { shopId } = await requireRole('CUSTOMER')
  const phone = String(formData.get('phone') ?? '')
  const barberId = String(formData.get('barberId') ?? '')
  if (!barberId) return { error: 'Pilih barber dulu', phone }
  const r = await createCheckIn({ shopId, rawPhone: phone, barberId, ipHash: ipHashFromHeaders(await headers()), now: new Date() })
  if (!r.ok) return { error: errorMessage(r.reason), phone, barberId }
  return { phone, barberId, status: r.status }
}

export async function redeemAction(prev: CheckInState): Promise<CheckInState> {
  const { shopId } = await requireRole('CUSTOMER')
  if (!prev.phone || !prev.barberId) return { ...prev, error: 'Check-in dulu' }
  const r = await requestRedemption({ shopId, rawPhone: prev.phone, barberId: prev.barberId, now: new Date() })
  if (!r.ok) return { ...prev, error: errorMessage(r.reason) }
  const redemption = await prisma.redemption.findFirstOrThrow({
    where: { shopId, code: r.code, expiresAt: r.expiresAt },
    include: { barber: { select: { name: true } } },
  })
  return { ...prev, error: undefined, redeem: { code: r.code, expiresAt: r.expiresAt.toISOString(), barberName: redemption.barber.name } }
}
