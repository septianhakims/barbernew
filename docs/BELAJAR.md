# Belajar dari Sistem Barber: Timeline 6 Minggu

Panduan ini untuk kamu yang mau paham **cara kerja aplikasi ini dari nol**, pakai bahasa sehari-hari.
Targetnya sekitar 1 jam per hari. Kalau satu minggu belum selesai, lanjutkan saja minggu itu. Tidak perlu buru-buru.

Setiap minggu ada:
- **Tujuan**: apa yang harus kamu pahami di akhir minggu.
- **Baca**: file yang dibuka.
- **Coba**: latihan kecil, langsung ubah kode.
- **Cek paham**: pertanyaan untuk menguji diri sendiri. Kalau bisa jawab dengan kata-katamu sendiri, berarti paham.

> Tips: sebelum mengubah apa pun, jalankan `git status`. Kalau hasil eksperimen jadi berantakan, jalankan `git checkout .` dan semua kembali seperti semula.

---

## Gambaran Besar Dulu (baca 10 menit)

Bayangkan barbershop dengan 3 barber: Andi, Budi, Candra. Setiap potongan rambut dibagi **40% untuk barber, 60% untuk pemilik**.

Masalahnya: kalau pelanggan bayar **tunai**, barber bisa saja tidak mencatatnya, lalu uangnya masuk kantong sendiri. Pemilik tidak tahu.

Solusinya pakai **dua catatan dari dua orang berbeda**:

1. **Pelanggan** "check-in" pakai nomor HP. Mereka mau melakukannya karena dapat **stempel** (10 stempel = potong gratis).
2. **Barber** mencatat setiap potongan, baik bayar QRIS maupun tunai.

Lalu sistem **mencocokkan** keduanya. Kalau ada pelanggan yang check-in tapi tidak ada catatan potongan dari barbernya, pemilik melihat tanda **"Perlu dicek"**.

Ibarat absen kelas: guru mencatat siapa yang hadir, murid juga mengisi daftar hadir sendiri. Kalau jumlahnya beda, ada yang perlu dicek.

### Aplikasi ini terdiri dari 3 lapis

| Lapis | Folder | Ibaratnya |
|---|---|---|
| **Otak** | `src/domain/` | Rumus-rumus. Cuma menghitung, tidak menyimpan apa pun. |
| **Gudang** | `src/server/` | Petugas gudang yang menyimpan dan mengambil data dari database. |
| **Etalase** | `src/app/` | Tampilan yang dilihat orang: tombol, halaman, form. |

Aturannya: **Etalase hanya boleh bicara ke Gudang, Gudang memakai Otak.** Ini yang membuat kodenya rapi.

---

## Minggu 1: Kenalan dan Bisa Menjalankan

**Tujuan:** bisa menjalankan aplikasi di laptop sendiri dan mencoba semua peran.

**Lakukan:**
1. Buka terminal di folder proyek, jalankan `npm run dev`, lalu buka http://localhost:3000.
2. Coba ketiga peran:
   - **Pemilik**: lihat kartu Budi yang merah. Klik "Perlu dicek".
   - **Barber**: buat transaksi tunai, lalu QRIS, lalu klik "Simulasikan pembayaran".
   - **Pelanggan**: check-in pakai nomor baru. Lalu klik "Isi nomor pelanggan langganan", check-in, dan tukar potong gratis.
3. Pakai kode 4 digit dari pelanggan di halaman Barber (kolom "Kode potong gratis"). Lihat totalnya berkurang.

**Baca:** [README.md](../README.md) dan halaman `/tentang` di aplikasi.

**Cek paham:**
- Kenapa pelanggan mau repot check-in?
- Apa arti "Perlu dicek: 3 pelanggan" di kartu Budi?
- Apa beda bayar QRIS dan tunai dari sisi pemilik? (Petunjuk: mana yang uangnya dipegang barber?)

---

## Minggu 2: Otak, Bagian 1 (Uang dan Waktu)

**Tujuan:** paham cara sistem menghitung bagi hasil dan menentukan "hari ini".

**Baca, berpasangan dengan tesnya:**
- [src/domain/money.ts](../src/domain/money.ts) dan [tests/domain/money.test.ts](../tests/domain/money.test.ts)
- [src/domain/time.ts](../src/domain/time.ts) dan [tests/domain/time.test.ts](../tests/domain/time.test.ts)

**Kenalan dengan "tes":** file `.test.ts` itu seperti kunci jawaban. Isinya "kalau input-nya ini, hasilnya harus itu". Jalankan dengan `npm test`. Hijau berarti benar, merah berarti ada yang salah.

**Konsep penting:**
- Uang selalu **angka bulat Rupiah** (50000, bukan 50000.5). Ini supaya tidak ada sen yang hilang karena pembulatan.
- Bagian barber dibulatkan **ke bawah**, sisanya untuk pemilik.
- Server menyimpan waktu dalam jam dunia (UTC). Indonesia (WIB) **7 jam lebih cepat**. Jam 23.30 WIB itu masih jam 16.30 UTC. Makanya ada fungsi khusus untuk menentukan "hari ini versi WIB".

**Coba:**
1. Di `money.test.ts`, ubah angka `20000` jadi `25000`, lalu jalankan `npm test`. Lihat tesnya jadi merah dan baca pesannya. Kembalikan lagi.
2. Tulis tes baru: potong rambut 65000 dengan bagian 40%, berapa bagian barber? Hitung manual dulu, baru tulis tesnya.

**Cek paham:**
- Kenapa uang tidak disimpan dalam bentuk desimal?
- Transaksi jam 00.30 WIB tanggal 5 Desember tercatat di tanggal berapa versi UTC?

---

## Minggu 3: Otak, Bagian 2 (Pencocokan dan Pelanggan)

**Tujuan:** paham inti sistem, yaitu cara check-in dicocokkan dengan transaksi.

**Baca:**
- [src/domain/matching.ts](../src/domain/matching.ts) dan [tests/domain/matching.test.ts](../tests/domain/matching.test.ts)
- [src/domain/customer.ts](../src/domain/customer.ts) dan [tests/domain/customer.test.ts](../tests/domain/customer.test.ts)

**Konsep penting:**
- Satu check-in dipasangkan dengan **satu** transaksi, dari **barber yang sama**, dengan selisih waktu **paling lama 90 menit**.
- Yang selisih waktunya paling dekat dipasangkan duluan. Ibarat mencari pasangan dansa: yang paling dekat dulu.
- Nomor HP `+62 812-3456-7890`, `6281234567890`, dan `081234567890` dianggap **orang yang sama**. Fungsi `normalizePhone` merapikannya jadi `08…`.

**Coba:**
1. Di tes matching, ubah jendela 90 menit jadi 30 menit. Mana yang jadi merah, dan kenapa?
2. Coba `normalizePhone` dengan nomor aneh, misalnya `0812-3456-7890 ` (ada spasi di akhir). Tulis tesnya.

**Cek paham:**
- Kalau pelanggan check-in ke Budi tapi yang memotong ternyata Andi, apa yang terjadi?
- Kenapa nomor HP perlu dirapikan dulu sebelum disimpan?

---

## Minggu 4: Gudang (Database dan Ledger)

**Tujuan:** paham cara data disimpan, terutama uang.

**Baca:**
- [prisma/schema.prisma](../prisma/schema.prisma): daftar semua tabel. Bayangkan seperti sheet-sheet di Excel.
- [src/server/ledger.ts](../src/server/ledger.ts): buku kas.
- [src/server/transactions.ts](../src/server/transactions.ts): alur transaksi.

**Konsep penting: Ledger (buku kas)**
- Uang **tidak pernah dihapus atau diedit**, hanya **ditambah baris baru**. Seperti buku kas tulis tangan: kalau salah, kamu tidak menghapus, tapi menulis baris koreksi.
- Saldo barber = jumlahkan semua baris miliknya.
- Ada 2 "kantong" per barber:
  - **SHARE**: bagian dia yang belum dibayar pemilik.
  - **CASH**: uang tunai pelanggan yang masih dia pegang.
- Tiap minggu: yang dibayar ke barber = SHARE − CASH. Kalau minus, jadi utang barber ke minggu depan.

**Konsep penting: Status transaksi**
`PENDING` (menunggu bayar), lalu `PAID` (lunas). Atau `EXPIRED` (QRIS tidak dibayar dalam 15 menit). Dari `PAID`, pemilik bisa membatalkan jadi `VOIDED`, dan alasannya wajib diisi.

**Coba:**
1. Jalankan `npx prisma studio`. Database terbuka di browser seperti Excel. Lihat tabel `LedgerEntry` setelah kamu membuat transaksi tunai: ada 2 baris baru (`TX_SHARE` dan `TX_CASH`).
2. Batalkan transaksi itu sebagai Pemilik, lalu lihat lagi: ada baris `VOID_*` bernilai minus.

**Cek paham:**
- Kenapa ledger tidak boleh diedit atau dihapus?
- Barber punya SHARE 60.000 dan CASH 50.000. Berapa yang dibayar pemilik ke dia minggu ini?
- Bagaimana kalau SHARE 20.000 dan CASH 50.000?

---

## Minggu 5: Etalase (Halaman dan Tombol)

**Tujuan:** paham cara tombol di layar memicu perubahan data.

**Baca, mulai dari yang paling sederhana:**
- [src/app/barber/page.tsx](../src/app/barber/page.tsx): halaman utama barber.
- [src/app/barber/baru/form.tsx](../src/app/barber/baru/form.tsx): form transaksi baru.
- [src/app/barber/actions.ts](../src/app/barber/actions.ts): apa yang terjadi saat tombol "Simpan" diklik.

**Konsep penting:**
- Ada kode yang jalan di **server** (`page.tsx`, `actions.ts`) dan ada yang jalan di **browser** (file yang diawali `'use client'`).
- **Server action** (`'use server'`) adalah fungsi di server yang bisa dipanggil langsung dari tombol di browser. Seperti menekan bel di kasir: browser menekan, server yang bekerja.
- **Sesi (cookie)**: cara aplikasi mengingat kamu sedang jadi Pemilik, Barber, atau Pelanggan.

**Coba:**
1. Ganti teks tombol "Transaksi baru" jadi "Catat potongan". Simpan, dan lihat berubah langsung di browser.
2. Tambahkan kartu ketiga di halaman barber: "Total uang hari ini". Petunjuk: datanya sudah ada di `h.today`, tinggal dijumlahkan `totalRp`-nya.

**Cek paham:**
- Kenapa perhitungan uang tidak dilakukan di browser?
- Apa yang terjadi kalau cookie sesi dihapus, lalu kamu membuka `/owner`?

---

## Minggu 6: Online-kan dan Hal-hal Lanjutan

**Tujuan:** paham jalannya kode dari laptop sampai jadi website.

**Alurnya:**
```
Laptop kamu ──git push──▶ GitHub ──otomatis──▶ Vercel ──▶ sistembarber.vercel.app
                                                  │
                                                  └──▶ database Neon (Singapore)
```

**Konsep penting:**
- **GitHub** = gudang kode online. **Vercel** = mesin yang menjalankan kode jadi website. **Neon** = database online.
- **Environment variable** (`.env`) = pengaturan rahasia, misalnya password database. Tidak boleh ikut ke GitHub. Makanya harus diisi manual di Vercel. Error "Missing password" waktu deploy pertama terjadi karena ini belum diisi.
- **Webhook QRIS**: saat pelanggan bayar, Midtrans (penyedia QRIS) mengirim pesan ke `/api/midtrans/notification`. Pesannya punya **tanda tangan digital** supaya orang lain tidak bisa memalsukan "sudah bayar".

**Coba:**
1. Ubah satu teks kecil, lalu jalankan `git add -A`, `git commit -m "ubah teks"`, dan `git push`. Tunggu 1–2 menit, lalu lihat berubah di website online.
2. Baca [src/server/payment.ts](../src/server/payment.ts) bagian `verifyMidtransSignature`. Coba jelaskan dengan bahasamu sendiri kenapa tanda tangan itu penting.

**Cek paham:**
- Kenapa file `.env` tidak boleh di-upload ke GitHub?
- Kalau Midtrans mengirim notifikasi "sudah bayar" dua kali, kenapa saldo barber tidak bertambah dua kali? (Petunjuk: cari `markPaid` di `transactions.ts`.)

---

## Setelah 6 Minggu: Proyek Latihan Mandiri

Pilih satu dan kerjakan sendiri. Tulis tesnya dulu, baru kodenya:

1. **Mudah:** tambahkan layanan "Creambath" lewat halaman Kelola, lalu pastikan muncul di form barber.
2. **Sedang:** di dashboard pemilik, tampilkan "Barber terbaik hari ini" (paling banyak potongan).
3. **Menantang:** kirim notifikasi (misalnya tampilkan banner) ke pemilik saat selisih Budi lebih dari 5.

---

## Kamus Singkat

| Istilah | Artinya |
|---|---|
| **Repo / Git** | Folder proyek yang mencatat semua riwayat perubahan |
| **Commit** | Satu "save point" perubahan |
| **Push** | Upload commit ke GitHub |
| **Database** | Tempat data disimpan permanen (seperti Excel raksasa) |
| **Prisma** | Penerjemah antara kode TypeScript dan database |
| **Tes** | Kode yang mengecek kode lain sudah benar |
| **Server** | Komputer yang menjalankan aplikasi dan menyimpan data |
| **Client / browser** | Tampilan di HP atau laptop pengguna |
| **Webhook** | Pesan otomatis dari layanan lain (misalnya Midtrans) ke aplikasi kita |
| **Environment variable** | Pengaturan rahasia di luar kode (password, kunci) |
| **Deploy** | Mengonline-kan aplikasi |
