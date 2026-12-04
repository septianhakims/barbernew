import { Suspense } from 'react'
import { listActiveServices } from '@/server/barber'
import { requireRole } from '@/server/session'
import { NewTransactionForm } from './form'

async function NewTransaction() {
  const { shopId } = await requireRole('BARBER')
  const services = await listActiveServices(shopId)
  return <NewTransactionForm services={services} />
}

export default function Page() {
  return (
    <div className="space-y-4">
      <h1 className="text-lg font-semibold">Transaksi baru</h1>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Memuat…</p>}>
        <NewTransaction />
      </Suspense>
    </div>
  )
}
