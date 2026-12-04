'use client'

import { useActionState } from 'react'
import { cn } from '@/lib/utils'
import type { ActionState } from './actions'

/** Form kecil untuk server action pemilik: tampilkan error, tombol nonaktif saat memproses. */
export function ActionForm({
  action,
  children,
  submitLabel,
  className,
  buttonClassName,
  onDone,
}: {
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>
  children?: React.ReactNode
  submitLabel: string
  className?: string
  buttonClassName?: string
  onDone?: () => void
}) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(async (prev, fd) => {
    const r = await action(prev, fd)
    if (r.ok) onDone?.()
    return r
  }, {})
  return (
    <form action={formAction} className={cn('flex flex-wrap items-end gap-2', className)}>
      {children}
      <button
        type="submit"
        disabled={pending}
        className={cn('h-9 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground disabled:opacity-50', buttonClassName)}
      >
        {pending ? 'Memproses…' : submitLabel}
      </button>
      {state.error && <p role="alert" className="w-full text-sm text-destructive">{state.error}</p>}
    </form>
  )
}
