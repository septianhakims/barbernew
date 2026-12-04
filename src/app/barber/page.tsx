import Link from 'next/link'
import { Suspense } from 'react'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { formatRupiah } from '@/domain/money'
import { formatTime, METHOD_LABEL, STATUS_LABEL } from '@/lib/messages'
import { getBarberHome } from '@/server/barber'
import { requireRole } from '@/server/session'
import { expireStaleTransactions } from '@/server/transactions'

async function BarberHome() {
  const { shopId, barberId } = await requireRole('BARBER')
  const now = new Date()
  await expireStaleTransactions(shopId, now)
  const h = await getBarberHome(shopId, barberId!, now)
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <Card>
          <CardContent className="space-y-1">
            <p className="text-xs text-muted-foreground">Bagianmu minggu ini</p>
            <p className="text-lg font-semibold tabular-nums">{formatRupiah(h.shareRp)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="space-y-1">
            <p className="text-xs text-muted-foreground">Tunai yang kamu pegang</p>
            <p className="text-lg font-semibold tabular-nums">{formatRupiah(h.cashRp)}</p>
          </CardContent>
        </Card>
        <Card className="col-span-2">
          <CardContent>
            <p className="text-sm" data-testid="today-count">
              Hari ini: <span className="font-semibold">{h.todayCount}</span> potongan
            </p>
          </CardContent>
        </Card>
      </div>

      <Link
        href="/barber/baru"
        className="flex h-14 w-full items-center justify-center rounded-xl bg-primary text-base font-semibold text-primary-foreground hover:bg-primary/90"
      >
        Transaksi baru
      </Link>

      <section>
        <h2 className="mb-2 text-sm font-medium text-muted-foreground">Transaksi hari ini</h2>
        {h.today.length === 0 ? (
          <p className="text-sm text-muted-foreground">Belum ada transaksi.</p>
        ) : (
          <ul className="divide-y rounded-xl border">
            {h.today.map((t) => (
              <li key={t.id}>
                <Link href={`/barber/transaksi/${t.id}`} className="flex items-center justify-between gap-3 px-3 py-2.5 hover:bg-muted/50">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{t.services}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatTime(t.createdAt)} · {METHOD_LABEL[t.paymentMethod]} · {formatRupiah(t.totalRp)}
                    </p>
                  </div>
                  <Badge variant={t.status === 'PAID' ? 'secondary' : t.status === 'PENDING' ? 'outline' : 'destructive'}>
                    {STATUS_LABEL[t.status]}
                  </Badge>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

export default function Page() {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Memuat…</p>}>
      <BarberHome />
    </Suspense>
  )
}
