'use client'

import { useActionState, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { formatTime } from '@/lib/messages'
import { cn } from '@/lib/utils'
import { checkInAction, redeemAction, type CheckInState } from './actions'

type Barber = { id: string; name: string; photoUrl: string | null }

export function CheckInForm({ barbers, regularPhone }: { barbers: Barber[]; regularPhone: string }) {
  const [state, formAction, pending] = useActionState<CheckInState, FormData>(
    (prev, fd) => (fd.get('intent') === 'redeem' ? redeemAction(prev) : checkInAction(prev, fd)),
    {},
  )
  const [phone, setPhone] = useState('')
  const [barberId, setBarberId] = useState('')

  if (state.redeem) {
    return (
      <div className="space-y-3 rounded-xl border p-6 text-center">
        <p className="text-sm text-muted-foreground">Tunjukkan kode ini ke {state.redeem.barberName}</p>
        <p className="font-mono text-6xl font-bold tracking-[0.3em]" data-testid="redeem-code">{state.redeem.code}</p>
        <p className="text-sm">Berlaku sampai {formatTime(new Date(state.redeem.expiresAt))}</p>
      </div>
    )
  }

  if (state.status) {
    const s = state.status
    return (
      <div className="space-y-4 rounded-xl border p-5 text-center">
        <p className="text-lg font-semibold">Check-in berhasil ✓</p>
        <div className="flex flex-wrap justify-center gap-1.5" aria-hidden>
          {Array.from({ length: s.stampsForFree }, (_, i) => (
            <span key={i} className={cn('size-6 rounded-full border-2', i < Math.min(s.totalStamps, s.stampsForFree) ? 'border-primary bg-primary' : 'border-muted-foreground/30')} />
          ))}
        </div>
        <p className="text-sm" data-testid="stamp-progress">
          {s.totalStamps}/{s.stampsForFree} stempel · {s.verifiedStamps} sudah terverifikasi
        </p>
        <p className="text-xs text-muted-foreground">Stempel terverifikasi setelah barber mencatat potonganmu.</p>
        {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
        {s.canRedeem && (
          <form action={formAction}>
            <input type="hidden" name="intent" value="redeem" />
            <Button type="submit" disabled={pending} className="h-12 w-full text-base">
              {pending ? 'Memproses…' : 'Tukar potong gratis'}
            </Button>
          </form>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <form action={formAction} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="phone" className="text-sm font-medium">Nomor HP</label>
          <Input id="phone" name="phone" type="tel" inputMode="tel" placeholder="0812…" value={phone} onChange={(e) => setPhone(e.target.value)} required className="h-11" />
        </div>
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Barber kamu hari ini</legend>
          <div className="grid grid-cols-3 gap-2">
            {barbers.map((b) => (
              <label
                key={b.id}
                className={cn(
                  'flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border p-3 text-sm',
                  barberId === b.id ? 'border-primary bg-primary/10' : 'hover:bg-muted',
                )}
              >
                <input type="radio" name="barberId" value={b.id} checked={barberId === b.id} onChange={() => setBarberId(b.id)} className="sr-only" />
                <span className="flex size-12 items-center justify-center rounded-full bg-muted text-lg font-semibold">{b.name[0]}</span>
                {b.name}
              </label>
            ))}
          </div>
        </fieldset>
        {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
        <Button type="submit" disabled={pending} className="h-12 w-full text-base">
          {pending ? 'Memproses…' : 'Check-in'}
        </Button>
      </form>

      <div className="rounded-xl border border-dashed p-3 text-sm">
        <p className="mb-2 text-muted-foreground">Bantuan demo: pelanggan langganan punya 10+ stempel.</p>
        <Button type="button" variant="outline" size="sm" onClick={() => setPhone(regularPhone)}>
          Isi nomor pelanggan langganan
        </Button>
      </div>
    </div>
  )
}
