import Link from 'next/link'
import { Suspense } from 'react'
import { listActiveBarbers } from '@/server/barber'
import { prisma } from '@/server/db'
import { requireRole } from '@/server/session'
import { switchBarberAction } from './actions'

async function BarberHeader() {
  const { shopId, barberId } = await requireRole('BARBER')
  const [me, barbers] = await Promise.all([
    prisma.barber.findUniqueOrThrow({ where: { id: barberId! }, select: { name: true } }),
    listActiveBarbers(shopId),
  ])
  return (
    <header className="flex items-center justify-between gap-2 border-b bg-background px-4 py-3">
      <div>
        <p className="text-xs text-muted-foreground">Barber</p>
        <p className="font-semibold">{me.name}</p>
      </div>
      <div className="flex items-center gap-3 text-sm">
        <form action={switchBarberAction} className="flex items-center gap-1">
          <label htmlFor="barberId" className="sr-only">Ganti barber</label>
          <select id="barberId" name="barberId" defaultValue={barberId} className="h-8 rounded-md border bg-background px-2 text-sm">
            {barbers.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
          <button type="submit" className="h-8 rounded-md border px-2 text-xs hover:bg-muted">Ganti barber</button>
        </form>
        <Link href="/" className="text-xs text-primary underline-offset-4 hover:underline">Ganti peran</Link>
      </div>
    </header>
  )
}

export default function BarberLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[480px] flex-col bg-background shadow-sm">
      <Suspense fallback={<div className="h-[61px] border-b" />}>
        <BarberHeader />
      </Suspense>
      <main className="flex-1 p-4">{children}</main>
    </div>
  )
}
