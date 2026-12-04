import Link from 'next/link'

export const metadata = { title: 'Cara kerja · Barber Bagi Hasil' }

const FLOW = [
  { who: 'Pelanggan', what: 'Scan QR kasir, check-in dengan nomor HP dan pilih barber. Dapat stempel member.' },
  { who: 'Barber', what: 'Mencatat potongan: QRIS dinamis (lunas otomatis lewat webhook) atau tunai.' },
  { who: 'Sistem', what: 'Mencocokkan check-in dengan transaksi barber yang sama dalam ±90 menit.' },
  { who: 'Pemilik', what: 'Melihat check-in tanpa transaksi ("Perlu dicek"), tunai yang dipegang, dan bagi hasil mingguan.' },
]

export default function Page() {
  return (
    <main className="mx-auto w-full max-w-2xl space-y-8 p-6">
      <Link href="/" className="text-sm text-primary underline-offset-4 hover:underline">← Kembali</Link>

      <section className="space-y-2">
        <h1 className="text-2xl font-semibold">Cara kerja</h1>
        <p>
          Di banyak barbershop, barber dibayar bagi hasil (misalnya 40% untuk barber, 60% untuk pemilik). Pembayaran tunai mudah
          tidak dicatat, dan pemilik tidak punya cara mengetahuinya.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Dua sumber pencatatan</h2>
        <p>
          Aplikasi ini tidak bergantung pada kejujuran satu pihak. Pelanggan punya alasan sendiri untuk check-in (stempel member,
          10 stempel = potong gratis), dan stempel baru <em>terverifikasi</em> kalau ada transaksi barber yang cocok. Jadi pelanggan ikut
          mendorong barber mencatat setiap potongan.
        </p>
        <ol className="space-y-2">
          {FLOW.map((f, i) => (
            <li key={f.who} className="flex gap-3 rounded-xl border bg-background p-3">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">{i + 1}</span>
              <span><span className="font-semibold">{f.who}.</span> {f.what}</span>
            </li>
          ))}
        </ol>
        <p className="text-sm text-muted-foreground">
          Selisih ditampilkan netral sebagai &quot;Perlu dicek&quot;. Bisa jadi pelanggan salah memilih barber.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Uang</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>Bagi hasil dihitung dari harga kotor. Biaya QRIS dan diskon potong gratis ditanggung pemilik.</li>
          <li>Semua uang tercatat di ledger yang hanya ditambah. Pembatalan oleh pemilik menulis entri balik dengan alasan wajib.</li>
          <li>Tiap minggu (Senin–Minggu WIB): dibayar ke barber = bagian − tunai yang ia pegang. Kalau minus, jadi utang ke minggu berikutnya.</li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Stack</h2>
        <p>Next.js (App Router), TypeScript, Tailwind + shadcn/ui, PostgreSQL + Prisma, iron-session, Midtrans Core API (QRIS), Vitest, Playwright.</p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Keterbatasan</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>Nomor HP tidak diverifikasi dengan OTP. Versi produksi sebaiknya memakai QR kasir yang berganti-ganti atau OTP.</li>
          <li>Ini demo: setiap pengunjung mendapat barbershop sendiri berisi data 30 hari, dihapus setelah 24 jam tidak aktif.</li>
          <li>Tanpa kunci Midtrans, pembayaran QRIS memakai gateway palsu dan tombol &quot;Simulasikan pembayaran&quot;.</li>
        </ul>
      </section>
    </main>
  )
}
