import { Suspense } from 'react'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { wibDayKey } from '@/domain/time'
import { formatTime } from '@/lib/messages'
import { getUnmatchedCheckIns } from '@/server/reports'
import { requireRole } from '@/server/session'

async function Gaps({ searchParams }: { searchParams: Promise<{ tanggal?: string }> }) {
  const { shopId } = await requireRole('OWNER')
  const { tanggal } = await searchParams
  const dayKey = tanggal && /^\d{4}-\d{2}-\d{2}$/.test(tanggal) ? tanggal : wibDayKey(new Date())
  const rows = await getUnmatchedCheckIns(shopId, dayKey)
  return (
    <div className="space-y-4">
      <form className="flex items-end gap-2">
        <div className="space-y-1">
          <label htmlFor="tanggal" className="text-sm font-medium">Tanggal</label>
          <input id="tanggal" name="tanggal" type="date" defaultValue={dayKey} className="block h-9 rounded-md border bg-background px-2 text-sm" />
        </div>
        <button type="submit" className="h-9 rounded-md border px-3 text-sm hover:bg-muted">Tampilkan</button>
      </form>
      <p className="rounded-lg bg-muted/60 p-3 text-sm text-muted-foreground">
        Bisa jadi pelanggan salah memilih barber. Cocokkan dengan barber terkait.
      </p>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">Semua check-in di tanggal ini punya transaksi yang cocok.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Jam</TableHead>
              <TableHead>Barber</TableHead>
              <TableHead>Nomor</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="tabular-nums">{formatTime(r.at)}</TableCell>
                <TableCell>{r.barberName}</TableCell>
                <TableCell className="font-mono">{r.phoneMasked}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  )
}

export default function Page({ searchParams }: { searchParams: Promise<{ tanggal?: string }> }) {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Check-in tanpa transaksi</h1>
        <p className="text-sm text-muted-foreground">Pelanggan check-in, tapi tidak ada potongan tercatat dalam 90 menit.</p>
      </div>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Memuat…</p>}>
        <Gaps searchParams={searchParams} />
      </Suspense>
    </div>
  )
}
