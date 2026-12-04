import { Suspense } from 'react'
import { Badge } from '@/components/ui/badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatRupiah } from '@/domain/money'
import { wibDayKey, wibDayRange } from '@/domain/time'
import { formatDate, formatTime, METHOD_LABEL, STATUS_LABEL } from '@/lib/messages'
import { cn } from '@/lib/utils'
import { listActiveBarbers } from '@/server/barber'
import { listOwnerTransactions } from '@/server/owner'
import { requireRole } from '@/server/session'
import { expireStaleTransactions } from '@/server/transactions'
import { VoidDialog } from './void-dialog'

type SP = { tanggal?: string; dari?: string; sampai?: string; barber?: string }
const isKey = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s)

async function Transactions({ searchParams }: { searchParams: Promise<SP> }) {
  const { shopId } = await requireRole('OWNER')
  const sp = await searchParams
  const now = new Date()
  await expireStaleTransactions(shopId, now)
  const dari = isKey(sp.dari) ? sp.dari! : isKey(sp.tanggal) ? sp.tanggal! : wibDayKey(now)
  const sampai = isKey(sp.sampai) ? sp.sampai! : dari
  const from = wibDayRange(dari).start
  const to = wibDayRange(sampai).end
  const [barbers, rows] = await Promise.all([
    listActiveBarbers(shopId),
    listOwnerTransactions(shopId, { from, to, barberId: sp.barber || undefined }),
  ])
  const multiDay = dari !== sampai
  return (
    <div className="space-y-4">
      <form className="flex flex-wrap items-end gap-2">
        <div className="space-y-1">
          <label htmlFor="dari" className="text-sm font-medium">Dari</label>
          <input id="dari" name="dari" type="date" defaultValue={dari} className="block h-9 rounded-md border bg-background px-2 text-sm" />
        </div>
        <div className="space-y-1">
          <label htmlFor="sampai" className="text-sm font-medium">Sampai</label>
          <input id="sampai" name="sampai" type="date" defaultValue={sampai} className="block h-9 rounded-md border bg-background px-2 text-sm" />
        </div>
        <div className="space-y-1">
          <label htmlFor="barber" className="text-sm font-medium">Barber</label>
          <select id="barber" name="barber" defaultValue={sp.barber ?? ''} className="block h-9 rounded-md border bg-background px-2 text-sm">
            <option value="">Semua</option>
            {barbers.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
        </div>
        <button type="submit" className="h-9 rounded-md border px-3 text-sm hover:bg-muted">Tampilkan</button>
      </form>

      <p className="text-sm text-muted-foreground">{rows.length} transaksi</p>
      <div className="overflow-x-auto rounded-xl border bg-background">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Waktu</TableHead>
              <TableHead>Barber</TableHead>
              <TableHead>Layanan</TableHead>
              <TableHead>Bayar</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead className="text-right">Bagian barber</TableHead>
              <TableHead>Status</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((t) => {
              const voided = t.status === 'VOIDED'
              return (
                <TableRow key={t.id} className={cn(voided && 'text-muted-foreground')}>
                  <TableCell className="tabular-nums whitespace-nowrap">{multiDay && `${formatDate(t.createdAt)} `}{formatTime(t.createdAt)}</TableCell>
                  <TableCell>{t.barberName}</TableCell>
                  <TableCell className={cn(voided && 'line-through')}>{t.services}</TableCell>
                  <TableCell>{METHOD_LABEL[t.paymentMethod]}</TableCell>
                  <TableCell className={cn('text-right tabular-nums', voided && 'line-through')}>{formatRupiah(t.totalRp)}</TableCell>
                  <TableCell className={cn('text-right tabular-nums', voided && 'line-through')}>{formatRupiah(t.barberShareRp)}</TableCell>
                  <TableCell>
                    <Badge variant={t.status === 'PAID' ? 'secondary' : 'outline'}>{STATUS_LABEL[t.status]}</Badge>
                    {voided && t.voidReason && <p className="mt-1 text-xs">Alasan: {t.voidReason}</p>}
                  </TableCell>
                  <TableCell className="text-right">
                    {t.status === 'PAID' && (
                      <VoidDialog txId={t.id} label={`${t.barberName} · ${t.services} · ${formatRupiah(t.totalRp)}`} />
                    )}
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}

export default function Page({ searchParams }: { searchParams: Promise<SP> }) {
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Transaksi</h1>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Memuat…</p>}>
        <Transactions searchParams={searchParams} />
      </Suspense>
    </div>
  )
}
