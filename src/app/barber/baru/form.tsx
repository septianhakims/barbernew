'use client'

import { useActionState, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { formatRupiah } from '@/domain/money'
import { cn } from '@/lib/utils'
import { createTxAction, type NewTxState } from '../actions'

type Service = { id: string; name: string; priceRp: number; isHaircut: boolean }

export function NewTransactionForm({ services }: { services: Service[] }) {
  const [state, formAction, pending] = useActionState<NewTxState, FormData>(createTxAction, {})
  const [selected, setSelected] = useState<string[]>([])
  const [method, setMethod] = useState<'QRIS' | 'CASH'>('QRIS')
  const [code, setCode] = useState('')

  const chosen = services.filter((s) => selected.includes(s.id))
  const gross = chosen.reduce((s, x) => s + x.priceRp, 0)
  const haircut = chosen.find((s) => s.isHaircut)
  const discount = code.trim().length === 4 && haircut ? haircut.priceRp : 0
  const total = gross - discount

  const toggle = (id: string) => setSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]))

  return (
    <form action={formAction} className="space-y-5">
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Layanan</legend>
        <div className="flex flex-wrap gap-2">
          {services.map((s) => {
            const on = selected.includes(s.id)
            return (
              <button
                key={s.id}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(s.id)}
                className={cn(
                  'rounded-full border px-3 py-2 text-left text-sm transition-colors',
                  on ? 'border-primary bg-primary text-primary-foreground' : 'bg-background hover:bg-muted',
                )}
              >
                <span className="block font-medium">{s.name}</span>
                <span className={cn('block text-xs', on ? 'text-primary-foreground/80' : 'text-muted-foreground')}>{formatRupiah(s.priceRp)}</span>
              </button>
            )
          })}
        </div>
        {selected.map((id) => (
          <input key={id} type="hidden" name="serviceId" value={id} />
        ))}
      </fieldset>

      <fieldset>
        <legend className="mb-2 text-sm font-medium">Cara bayar</legend>
        <div className="grid grid-cols-2 gap-2">
          {(['QRIS', 'CASH'] as const).map((m) => (
            <label
              key={m}
              className={cn(
                'flex h-12 cursor-pointer items-center justify-center rounded-xl border text-sm font-medium',
                method === m ? 'border-primary bg-primary/10' : 'hover:bg-muted',
              )}
            >
              <input type="radio" name="paymentMethod" value={m} checked={method === m} onChange={() => setMethod(m)} className="sr-only" />
              {m === 'QRIS' ? 'QRIS' : 'Tunai'}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="space-y-1.5">
        <label htmlFor="redeemCode" className="text-sm font-medium">Kode potong gratis (opsional)</label>
        <Input
          id="redeemCode"
          name="redeemCode"
          inputMode="numeric"
          maxLength={4}
          placeholder="4 digit"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
        />
      </div>

      <div className="rounded-xl border bg-muted/40 p-3 text-sm">
        <div className="flex justify-between"><span>Subtotal</span><span className="tabular-nums">{formatRupiah(gross)}</span></div>
        {discount > 0 && (
          <div className="flex justify-between text-muted-foreground"><span>Potong gratis</span><span className="tabular-nums">−{formatRupiah(discount)}</span></div>
        )}
        <div className="mt-1 flex justify-between text-base font-semibold"><span>Total</span><span className="tabular-nums">{formatRupiah(total)}</span></div>
      </div>

      {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}

      <Button type="submit" disabled={pending || selected.length === 0} className="h-12 w-full text-base">
        {pending ? 'Menyimpan…' : 'Simpan transaksi'}
      </Button>
    </form>
  )
}
