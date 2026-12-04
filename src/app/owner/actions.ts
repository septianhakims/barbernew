'use server'

import { refresh } from 'next/cache'
import { errorMessage } from '@/lib/messages'
import { DomainError } from '@/server/errors'
import { closePeriod, markPeriodLinePaid, recordCashDeposit } from '@/server/periods'
import { requireRole } from '@/server/session'
import { updateBarber, updateStampsForFree, upsertService } from '@/server/settings'
import { voidTransaction } from '@/server/transactions'

export type ActionState = { error?: string; ok?: boolean }

async function run(fn: (shopId: string) => Promise<unknown>): Promise<ActionState> {
  const { shopId } = await requireRole('OWNER')
  try {
    await fn(shopId)
  } catch (e) {
    if (e instanceof DomainError) return { error: errorMessage(e.code) }
    throw e
  }
  refresh()
  return { ok: true }
}

const str = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim()
const int = (fd: FormData, k: string) => Number(str(fd, k).replace(/\D/g, '') || NaN)

export async function voidTxAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run((shopId) => voidTransaction({ shopId, txId: str(fd, 'txId'), reason: str(fd, 'reason'), now: new Date() }))
}

export async function depositAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run((shopId) => recordCashDeposit({ shopId, barberId: str(fd, 'barberId'), amountRp: int(fd, 'amountRp'), now: new Date() }))
}

export async function closePeriodAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run((shopId) => closePeriod({ shopId, weekStart: new Date(str(fd, 'weekStart')), now: new Date() }))
}

export async function markLinePaidAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run((shopId) => markPeriodLinePaid({ shopId, lineId: str(fd, 'lineId'), now: new Date() }))
}

export async function updateBarberAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run((shopId) =>
    updateBarber(shopId, str(fd, 'barberId'), { name: str(fd, 'name'), sharePct: Number(str(fd, 'sharePct')), active: fd.get('active') === 'on' }),
  )
}

export async function upsertServiceAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run((shopId) =>
    upsertService(shopId, {
      id: str(fd, 'id') || undefined,
      name: str(fd, 'name'),
      priceRp: int(fd, 'priceRp'),
      isHaircut: fd.get('isHaircut') === 'on',
      active: fd.get('active') === 'on',
    }),
  )
}

export async function updateStampsAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run((shopId) => updateStampsForFree(shopId, Number(str(fd, 'stampsForFree'))))
}
