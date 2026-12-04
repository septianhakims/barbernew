import Link from 'next/link'
import { Suspense } from 'react'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatRupiah } from '@/domain/money'
import { formatDate } from '@/lib/messages'
import { cn } from '@/lib/utils'
import { getDashboard } from '@/server/reports'
import { requireRole } from '@/server/session'
import { expireStaleTransactions } from '@/server/transactions'

async function Dashboard() {
  const { shopId } = await requireRole('OWNER')
  const now = new Date()
  await expireStaleTransactions(shopId, now)
  const d = await getDashboard(shopId, now)
  const revenue = [
    { label: 'QRIS', rp: d.revenue.qrisRp },
    { label: 'Tunai', rp: d.revenue.cashRp },
    { label: 'Promo (potong gratis)', rp: d.revenue.promoRp },
    { label: 'Biaya QRIS', rp: d.revenue.feeRp },
  ]
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Hari ini</h1>
        <p className="text-sm text-muted-foreground">{formatDate(now)} · check-in pelanggan dibanding potongan yang dicatat barber</p>
      </div>

      {d.lateSettlements.length > 0 && (
        <div role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <p className="font-medium">Pembayaran QRIS masuk setelah transaksi kedaluwarsa (7 hari terakhir)</p>
          <ul className="mt-1 list-disc pl-5">
            {d.lateSettlements.map((l) => (
              <li key={l.txId}>
                {formatDate(l.at)} · {formatRupiah(l.totalRp)} · <span className="font-mono text-xs">{l.txId}</span>
              </li>
            ))}
          </ul>
          <p className="mt-1">Uang sudah diterima Midtrans. Cek di dashboard Midtrans dan catat ulang transaksinya.</p>
        </div>
      )}

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {d.gaps.map((g) => (
          <Card key={g.barberId} className={cn(g.gap > 0 && 'ring-2 ring-destructive')} data-testid={`gap-${g.name}`}>
            <CardContent className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="font-semibold">{g.name}</p>
                {g.gap > 0 && <Badge variant="destructive">Perlu dicek</Badge>}
              </div>
              <p className="text-sm text-muted-foreground">
                Check-in <span className="font-medium text-foreground">{g.checkIns}</span> · Tercatat{' '}
                <span className="font-medium text-foreground">{g.transactions}</span>
              </p>
              {g.gap > 0 && (
                <Link href={`/owner/selisih?tanggal=${d.dayKey}`} className="inline-block text-sm font-medium text-destructive underline-offset-4 hover:underline">
                  Perlu dicek: {g.gap} pelanggan →
                </Link>
              )}
            </CardContent>
          </Card>
        ))}
      </section>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {revenue.map((r) => (
          <Card key={r.label}>
            <CardContent className="space-y-1">
              <p className="text-xs text-muted-foreground">{r.label}</p>
              <p className="text-lg font-semibold tabular-nums">{formatRupiah(r.rp)}</p>
            </CardContent>
          </Card>
        ))}
      </section>

      <Card>
        <CardHeader>
          <CardTitle>Tunai dipegang</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Barber</TableHead>
                <TableHead className="text-right">Tunai</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {d.cashHeld.map((c) => (
                <TableRow key={c.barberId}>
                  <TableCell>{c.name}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatRupiah(c.rp)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  )
}

export default function Page() {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Memuat…</p>}>
      <Dashboard />
    </Suspense>
  )
}
