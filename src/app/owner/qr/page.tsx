import { headers } from 'next/headers'
import QRCode from 'qrcode'
import { Suspense } from 'react'
import { requireRole } from '@/server/session'
import { PrintButton } from './print-button'

async function CashierQr() {
  await requireRole('OWNER')
  const h = await headers()
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost:3000'
  const proto = h.get('x-forwarded-proto') ?? (host.startsWith('localhost') ? 'http' : 'https')
  const url = `${proto}://${host}/checkin`
  const svg = await QRCode.toString(url, { type: 'svg', margin: 1, width: 360 })
  return (
    <div className="mx-auto max-w-md space-y-4 rounded-2xl border bg-background p-8 text-center print:border-0">
      <h1 className="text-3xl font-bold">Scan untuk dapat stempel</h1>
      <p className="text-muted-foreground">10 stempel = 1 potong gratis</p>
      <div className="mx-auto w-72" dangerouslySetInnerHTML={{ __html: svg }} />
      <p className="font-mono text-xs text-muted-foreground">{url}</p>
      <PrintButton />
    </div>
  )
}

export default function Page() {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Memuat…</p>}>
      <CashierQr />
    </Suspense>
  )
}
