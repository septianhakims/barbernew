import Link from 'next/link'
import { Suspense } from 'react'
import { REGULAR_PHONE } from '@/server/demo/build'
import { listActiveBarbers } from '@/server/barber'
import { requireRole } from '@/server/session'
import { CheckInForm } from './form'

async function CheckIn() {
  const { shopId } = await requireRole('CUSTOMER')
  const barbers = await listActiveBarbers(shopId)
  return <CheckInForm barbers={barbers} regularPhone={REGULAR_PHONE} />
}

export default function Page() {
  return (
    <main className="mx-auto min-h-dvh w-full max-w-[480px] space-y-4 bg-background p-4 shadow-sm">
      <div>
        <h1 className="text-xl font-semibold">Check-in pelanggan</h1>
        <p className="text-sm text-muted-foreground">Kumpulkan stempel. 10 stempel = potong gratis.</p>
      </div>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Memuat…</p>}>
        <CheckIn />
      </Suspense>
      <Link href="/" className="block text-center text-xs text-primary underline-offset-4 hover:underline">Ganti peran</Link>
    </main>
  )
}
