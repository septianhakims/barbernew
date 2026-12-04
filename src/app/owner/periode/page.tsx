import Link from 'next/link'
import { Suspense } from 'react'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatRupiah } from '@/domain/money'
import { wibDayKey } from '@/domain/time'
import { formatDate } from '@/lib/messages'
import { prisma } from '@/server/db'
import { listPeriods } from '@/server/periods'
import { requireRole } from '@/server/session'
import { ActionForm } from '../action-form'
import { closePeriodAction, markLinePaidAction } from '../actions'

async function Periods() {
  const { shopId } = await requireRole('OWNER')
  const now = new Date()
  const periods = await listPeriods(shopId, now)
  // id baris penutupan untuk tombol "Tandai sudah dibayar"
  const closeIds = periods.flatMap((p) => (p.closeId ? [p.closeId] : []))
  const lineRows = await prisma.periodCloseLine.findMany({ where: { shopId, periodCloseId: { in: closeIds } }, select: { id: true, periodCloseId: true, barberId: true } })
  const lineId = (closeId: string, barberId: string) => lineRows.find((l) => l.periodCloseId === closeId && l.barberId === barberId)?.id

  return (
    <div className="space-y-4">
      {periods.map((p, idx) => {
        const current = idx === 0
        const dari = wibDayKey(p.start)
        const sampai = wibDayKey(new Date(+p.end - 1))
        const txLink = (barberId: string) => `/owner/transaksi?dari=${dari}&sampai=${sampai}&barber=${barberId}`
        return (
          <Card key={+p.start}>
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <CardTitle>
                {formatDate(p.start)} – {formatDate(new Date(+p.end - 1))}
              </CardTitle>
              {current ? (
                <Badge variant="outline">Sementara</Badge>
              ) : p.closed ? (
                <Badge variant="secondary">Ditutup</Badge>
              ) : (
                <ActionForm action={closePeriodAction} submitLabel="Tutup periode">
                  <input type="hidden" name="weekStart" value={p.start.toISOString()} />
                </ActionForm>
              )}
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Barber</TableHead>
                    <TableHead className="text-right">Bagian</TableHead>
                    <TableHead className="text-right">Tunai dipegang</TableHead>
                    <TableHead className="text-right">Dibayar</TableHead>
                    <TableHead className="text-right">Utang</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {p.lines.map((l) => {
                    const id = p.closeId ? lineId(p.closeId, l.barberId) : undefined
                    return (
                      <TableRow key={l.barberId}>
                        <TableCell>{l.name}</TableCell>
                        {[l.shareRp, l.cashHeldRp, l.payoutRp, l.debtRp].map((v, i) => (
                          <TableCell key={i} className="text-right tabular-nums">
                            <Link href={txLink(l.barberId)} className="underline-offset-4 hover:underline">{formatRupiah(v)}</Link>
                          </TableCell>
                        ))}
                        <TableCell className="text-right">
                          {p.closed && id && (l.paidAt ? (
                            <span className="text-xs text-muted-foreground">Sudah dibayar</span>
                          ) : l.payoutRp > 0 ? (
                            <ActionForm action={markLinePaidAction} submitLabel="Tandai sudah dibayar" className="justify-end" buttonClassName="h-7 text-xs">
                              <input type="hidden" name="lineId" value={id} />
                            </ActionForm>
                          ) : null)}
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        )
      })}
    </div>
  )
}

export default function Page() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Periode bagi hasil</h1>
        <p className="text-sm text-muted-foreground">Minggu Senin–Minggu. Dibayar = bagian − tunai dipegang; kalau minus jadi utang ke minggu berikutnya.</p>
      </div>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Memuat…</p>}>
        <Periods />
      </Suspense>
    </div>
  )
}
