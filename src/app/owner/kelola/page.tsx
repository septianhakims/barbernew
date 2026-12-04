import { Suspense } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { getOwnerSettings } from '@/server/owner'
import { requireRole } from '@/server/session'
import { ActionForm } from '../action-form'
import { updateBarberAction, updateStampsAction, upsertServiceAction } from '../actions'

const input = 'block h-9 rounded-md border bg-background px-2 text-sm'

function ServiceForm({ s }: { s?: { id: string; name: string; priceRp: number; isHaircut: boolean; active: boolean } }) {
  return (
    <ActionForm action={upsertServiceAction} submitLabel={s ? 'Simpan' : 'Tambah'} className="border-b pb-3 last:border-0">
      {s && <input type="hidden" name="id" value={s.id} />}
      <input name="name" aria-label="Nama layanan" defaultValue={s?.name} placeholder="Nama layanan" required className={`${input} w-48`} />
      <input name="priceRp" aria-label="Harga" inputMode="numeric" defaultValue={s?.priceRp} placeholder="Harga" required className={`${input} w-28`} />
      <label className="flex h-9 items-center gap-1 text-sm"><input type="checkbox" name="isHaircut" defaultChecked={s?.isHaircut} /> Potong rambut</label>
      <label className="flex h-9 items-center gap-1 text-sm"><input type="checkbox" name="active" defaultChecked={s?.active ?? true} /> Aktif</label>
    </ActionForm>
  )
}

async function Settings() {
  const { shopId } = await requireRole('OWNER')
  const s = await getOwnerSettings(shopId)
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle>Barber</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {s.barbers.map((b) => (
            <ActionForm key={b.id} action={updateBarberAction} submitLabel="Simpan" className="border-b pb-3 last:border-0">
              <input type="hidden" name="barberId" value={b.id} />
              <input name="name" aria-label="Nama barber" defaultValue={b.name} required className={`${input} w-40`} />
              <label className="flex items-center gap-1 text-sm">
                <input name="sharePct" aria-label="Bagian barber (%)" type="number" min={0} max={100} defaultValue={b.sharePct} className={`${input} w-20`} />%
              </label>
              <label className="flex h-9 items-center gap-1 text-sm"><input type="checkbox" name="active" defaultChecked={b.active} /> Aktif</label>
            </ActionForm>
          ))}
          <p className="text-xs text-muted-foreground">Perubahan persentase hanya berlaku untuk transaksi baru.</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Layanan</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {s.services.map((v) => <ServiceForm key={v.id} s={v} />)}
          <p className="pt-2 text-sm font-medium">Layanan baru</p>
          <ServiceForm />
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Stempel member</CardTitle></CardHeader>
        <CardContent>
          <ActionForm action={updateStampsAction} submitLabel="Simpan">
            <label className="flex items-center gap-2 text-sm">
              <input name="stampsForFree" type="number" min={1} max={50} defaultValue={s.stampsForFree} className={`${input} w-20`} />
              stempel untuk satu potong gratis
            </label>
          </ActionForm>
        </CardContent>
      </Card>
    </div>
  )
}

export default function Page() {
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Kelola</h1>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Memuat…</p>}>
        <Settings />
      </Suspense>
    </div>
  )
}
