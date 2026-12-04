import { Suspense } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatRupiah } from '@/domain/money'
import { formatDate, formatTime } from '@/lib/messages'
import { getDashboard } from '@/server/reports'
import { listCashDeposits } from '@/server/owner'
import { requireRole } from '@/server/session'
import { ActionForm } from '../action-form'
import { depositAction } from '../actions'

async function Cash() {
  const { shopId } = await requireRole('OWNER')
  const [d, deposits] = await Promise.all([getDashboard(shopId, new Date()), listCashDeposits(shopId)])
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle>Tunai dipegang barber</CardTitle></CardHeader>
        <CardContent>
          <Table>
            <TableBody>
              {d.cashHeld.map((c) => (
                <TableRow key={c.barberId}>
                  <TableCell>{c.name}</TableCell>
                  <TableCell className="text-right tabular-nums" data-testid={`cash-${c.name}`}>{formatRupiah(c.rp)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Catat setoran</CardTitle></CardHeader>
        <CardContent>
          <ActionForm action={depositAction} submitLabel="Simpan setoran">
            <div className="space-y-1">
              <label htmlFor="barberId" className="text-sm font-medium">Barber</label>
              <select id="barberId" name="barberId" required className="block h-9 rounded-md border bg-background px-2 text-sm">
                {d.cashHeld.map((c) => (
                  <option key={c.barberId} value={c.barberId}>{c.name}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="amountRp" className="text-sm font-medium">Jumlah (Rp)</label>
              <input id="amountRp" name="amountRp" inputMode="numeric" required placeholder="100000" className="block h-9 w-40 rounded-md border bg-background px-2 text-sm" />
            </div>
          </ActionForm>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Riwayat setoran</CardTitle></CardHeader>
        <CardContent>
          {deposits.length === 0 ? (
            <p className="text-sm text-muted-foreground">Belum ada setoran.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Waktu</TableHead>
                  <TableHead>Barber</TableHead>
                  <TableHead className="text-right">Jumlah</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {deposits.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="tabular-nums">{formatDate(r.at)} {formatTime(r.at)}</TableCell>
                    <TableCell>{r.barberName}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatRupiah(r.amountRp)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

export default function Page() {
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Tunai</h1>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Memuat…</p>}>
        <Cash />
      </Suspense>
    </div>
  )
}
