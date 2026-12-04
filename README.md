# Barber Bagi Hasil

Demo web app untuk barbershop dengan sistem bagi hasil. Barber mencatat potongan (QRIS dinamis atau tunai), pelanggan check-in untuk stempel member, dan pemilik melihat selisih, tunai yang dipegang barber, dan bagi hasil mingguan. Setiap pengunjung demo mendapat barbershop sendiri.

> Barber terima tunai tapi tidak dicatat? Aplikasi ini mendeteksinya.

## Masalah

Di banyak barbershop, barber dibayar bagi hasil (default 40% barber, 60% pemilik). Pembayaran tunai mudah tidak dicatat, dan pemilik tidak punya cara mengetahuinya.

## Cara kerja: dua sumber pencatatan

1. **Pelanggan** scan QR kasir, check-in dengan nomor HP, dan memilih barber. Ia mendapat stempel member (10 stempel = potong gratis).
2. **Barber** mencatat potongan: QRIS dinamis (lunas otomatis lewat webhook Midtrans) atau tunai.
3. **Sistem** mencocokkan check-in dengan transaksi lunas dari barber yang sama dalam ±90 menit. Pencocokan greedy, selisih waktu terdekat dulu. Stempel baru *terverifikasi* kalau ada pasangannya, jadi pelanggan ikut mendorong barber mencatat.
4. **Pemilik** melihat per barber: "Check-in N · Tercatat M". Kalau check-in lebih banyak, kartu barber ditandai **Perlu dicek** dan ada daftar check-in tanpa transaksi (nomor tersamar).

```
Pelanggan ──check-in──▶ CheckIn ─┐
                                 ├─ cocokkan (barber sama, ±90 menit) ─▶ selisih harian ─▶ Pemilik
Barber ──transaksi──▶ Transaction┘
              │
              └─ lunas ─▶ Ledger (append-only) ─▶ saldo bagian & tunai ─▶ periode mingguan
```

### Uang

- Rupiah integer. Bagi hasil dari harga kotor. Bagian barber `floor`, sisanya pemilik.
- Biaya QRIS (MDR, default 0,7%) dan diskon potong gratis ditanggung pemilik.
- Semua uang tercatat di ledger yang hanya ditambah. Saldo = jumlah entri dengan `effectiveAt < asOf`.
- Pembatalan hanya oleh pemilik, alasan wajib, tercatat di audit log. Pembatalan menulis entri balik di minggu berjalan, jadi snapshot periode lama tidak berubah.
- Periode Senin–Minggu WIB. Dibayar ke barber = bagian − tunai yang ia pegang. Kalau minus, jadi utang yang terbawa ke minggu berikutnya.

### Keterbatasan

- Nomor HP tidak diverifikasi dengan OTP. Versi produksi sebaiknya memakai QR kasir yang berganti-ganti atau OTP.
- QR kasir mengarah ke `/checkin`, yang di demo butuh sesi pelanggan. Scan dari HP lain tanpa sesi akan diarahkan ke halaman awal.
- Tanpa `MIDTRANS_SERVER_KEY`, QRIS memakai gateway palsu dan tombol "Simulasikan pembayaran".

## Stack

Next.js 16 (App Router, Cache Components), TypeScript, Tailwind + shadcn/ui, PostgreSQL + Prisma 7 (adapter `pg`), iron-session, qrcode, Midtrans Core API (QRIS), Vitest, Playwright.

## Struktur

```
src/domain/   fungsi murni: uang, waktu WIB, pencocokan, stempel, settlement (tes unit)
src/server/   layanan Prisma: ledger, check-in, transaksi, pembayaran, periode, laporan, demo
src/app/      halaman & server action (hanya memanggil src/server)
tests/        domain/ (unit), integration/ (Postgres sungguhan)
e2e/          Playwright smoke test
```

## Menjalankan lokal

Butuh Node 22+.

```bash
npm install            # juga menjalankan prisma generate
cp .env.example .env   # sesuaikan bila perlu
npm run db             # Postgres lokal tanpa Docker (embedded-postgres, port 5432, data di .pgdata/)
npx prisma db push     # di terminal lain: buat tabel di DB `barber`
npm run dev
```

Buka http://localhost:3000, lalu pilih peran. Data demo (30 hari, barber Andi/Budi/Candra) dibuat otomatis.

Sudah punya Postgres sendiri? Lewati `npm run db` dan arahkan `DATABASE_URL` ke database itu.

### Environment

| Variabel | Keterangan |
|---|---|
| `DATABASE_URL` | Koneksi Postgres |
| `SESSION_PASSWORD` | Minimal 32 karakter acak, untuk cookie sesi |
| `MIDTRANS_SERVER_KEY` | Kosong = gateway palsu |
| `MIDTRANS_IS_PRODUCTION` | `true` memakai API produksi Midtrans dan menyembunyikan tombol simulasi |
| `QRIS_MDR_PERCENT` | Default `0.7` |
| `CRON_SECRET` | Untuk `GET /api/cron/cleanup` (header `Authorization: Bearer …`) |
| `IP_HASH_SALT` | Garam hash IP (IP mentah tidak disimpan) |

## Tes

```bash
npm test           # unit (src/domain, builder demo)
npm run test:int   # integrasi; otomatis menyalakan Postgres lokal dan memakai DB `barber_test` (.env.test)
npm run test:e2e   # Playwright; butuh Postgres jalan (npm run db). Sekali saja: npx playwright install chromium
```

## Deploy (Vercel + Neon)

1. Buat database Neon, isi env di Vercel (tanpa `MIDTRANS_SERVER_KEY` kalau belum punya akun sandbox).
2. `DATABASE_URL=<neon> npx prisma db push`.
3. Deploy. `vercel.json` menjadwalkan cleanup shop demo tidak aktif setiap hari.
4. Kalau memakai server key sandbox, atur URL notifikasi di dashboard Midtrans ke `/api/midtrans/notification`.
