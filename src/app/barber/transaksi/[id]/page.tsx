import Link from 'next/link'
import { notFound } from 'next/navigation'
import QRCode from 'qrcode'
import { Suspense } from 'react'
import { Badge } from '@/components/ui/badge'
import { formatRupiah } from '@/domain/money'
import { formatTime, METHOD_LABEL, STATUS_LABEL } from '@/lib/messages'
import { getBarberTransaction } from '@/server/barber'
import { requireRole } from '@/server/session'
import { expireStaleTransactions } from '@/server/transactions'
import { QrisWaiting } from './qris-waiting'

async function TransactionDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { shopId, barberId } = await requireRole('BARBER')
  await expireStaleTransactions(shopId, new Date())
  const tx = await getBarberTransaction(shopId, barberId!, id)
  if (!tx) notFound()

  const pendingQris = tx.status === 'PENDING' && tx.paymentMethod === 'QRIS' && tx.qrString && tx.expiresAt
  const qrDataUrl = pendingQris ? await QRCode.toDataURL(tx.qrString!, { width: 280, margin: 1 }) : null

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold">Transaksi {formatTime(tx.createdAt)}</h1>
        <Badge variant={tx.status === 'PAID' ? 'secondary' : tx.status === 'PENDING' ? 'outline' : 'destructive'}>
          {STATUS_LABEL[tx.status]}
        </Badge>
      </div>

      <ul className="divide-y rounded-xl border text-sm">
        {tx.lines.map((l, i) => (
          <li key={i} className="flex justify-between px-3 py-2">
            <span>{l.name}{l.discountRp > 0 && <span className="ml-1 text-xs text-muted-foreground">(gratis)</span>}</span>
            <span className="tabular-nums">{formatRupiah(l.priceRp - l.discountRp)}</span>
          </li>
        ))}
        <li className="flex justify-between px-3 py-2 font-semibold">
          <span>Total · {METHOD_LABEL[tx.paymentMethod]}</span>
          <span className="tabular-nums">{formatRupiah(tx.totalRp)}</span>
        </li>
      </ul>

      {pendingQris ? (
        <QrisWaiting
          txId={tx.id}
          expiresAt={tx.expiresAt!.toISOString()}
          qrDataUrl={qrDataUrl!}
          canSimulate={process.env.MIDTRANS_IS_PRODUCTION !== 'true'}
        />
      ) : tx.status === 'PAID' ? (
        <p className="rounded-xl bg-emerald-50 p-4 text-center font-medium text-emerald-700">
          {tx.paymentMethod === 'QRIS' ? 'Pembayaran diterima ✓' : 'Transaksi tercatat ✓'}
        </p>
      ) : null}

      <Link href="/barber" className="block text-center text-sm text-primary underline-offset-4 hover:underline">
        Kembali
      </Link>
    </div>
  )
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Memuat…</p>}>
      <TransactionDetail params={params} />
    </Suspense>
  )
}
