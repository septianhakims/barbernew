import Link from 'next/link'
import { Suspense } from 'react'
import { enterDemo, resetDemo } from './actions/demo'

const ROLES = [
  { role: 'OWNER' as const, label: 'Masuk sebagai Pemilik', hint: 'Lihat selisih check-in vs potongan, tunai, dan bagi hasil.' },
  { role: 'BARBER' as const, label: 'Masuk sebagai Barber', hint: 'Catat potongan, bayar QRIS atau tunai.' },
  { role: 'CUSTOMER' as const, label: 'Masuk sebagai Pelanggan', hint: 'Check-in untuk stempel, tukar potong gratis.' },
]

async function Notice({ searchParams }: { searchParams: Promise<{ error?: string; reset?: string }> }) {
  const sp = await searchParams
  if (sp.error === 'limit')
    return <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Terlalu banyak demo dibuat dari jaringan ini. Coba lagi dalam satu jam.</p>
  if (sp.reset) return <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">Demo sudah diatur ulang dengan data baru.</p>
  return null
}

export default function Home({ searchParams }: { searchParams: Promise<{ error?: string; reset?: string }> }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col justify-center gap-8 p-6">
      <div className="space-y-3">
        <p className="text-sm font-medium text-muted-foreground">Barber Bagi Hasil · demo</p>
        <h1 className="text-3xl font-semibold leading-tight">Barber terima tunai tapi tidak dicatat? Aplikasi ini mendeteksinya.</h1>
        <p className="text-muted-foreground">
          Pelanggan check-in untuk stempel member. Barber mencatat potongan. Kalau check-in lebih banyak dari potongan yang tercatat, pemilik langsung melihatnya.
        </p>
      </div>

      <Suspense fallback={null}>
        <Notice searchParams={searchParams} />
      </Suspense>

      <div className="grid gap-3">
        {ROLES.map((r, i) => (
          <form key={r.role} action={enterDemo.bind(null, r.role, undefined)}>
            <button
              className={
                i === 0
                  ? 'w-full rounded-xl bg-primary px-4 py-3 text-left text-primary-foreground hover:bg-primary/90'
                  : 'w-full rounded-xl border bg-background px-4 py-3 text-left hover:bg-muted'
              }
            >
              <span className="block font-semibold">{r.label}</span>
              <span className={i === 0 ? 'block text-sm text-primary-foreground/80' : 'block text-sm text-muted-foreground'}>{r.hint}</span>
            </button>
          </form>
        ))}
      </div>

      <div className="space-y-2 text-sm text-muted-foreground">
        <p>Data demo milikmu sendiri, dihapus otomatis setelah 24 jam tidak aktif.</p>
        <div className="flex items-center gap-4">
          <form action={resetDemo}>
            <button className="text-primary underline-offset-4 hover:underline">Reset demo saya</button>
          </form>
          <Link href="/tentang" className="text-primary underline-offset-4 hover:underline">Cara kerja</Link>
        </div>
      </div>
    </main>
  )
}
