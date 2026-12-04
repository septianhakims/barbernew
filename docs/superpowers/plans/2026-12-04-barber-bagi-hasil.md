# Rencana Implementasi: Aplikasi Pencatatan & Bagi Hasil Barbershop

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Web app demo portofolio. Barber mencatat potongan (QRIS dinamis atau tunai), pelanggan check-in untuk stempel member, dan pemilik melihat selisih, saldo tunai, dan bagi hasil 60/40. Setiap pengunjung demo mendapat barbershop sendiri.

**Architecture:** Satu proyek Next.js (App Router) dengan tiga lapisan:
- `src/domain/`: fungsi murni tanpa I/O (uang, waktu WIB, pencocokan, stempel, settlement), diuji unit.
- `src/server/`: layanan yang menulis ke Postgres lewat Prisma, diuji integrasi dengan DB sungguhan.
- `src/app/`: halaman dan server action yang hanya memanggil `src/server/`.

Semua uang berasal dari ledger yang hanya ditambah (append-only). Saldo dihitung dari jumlah entri dengan `effectiveAt < asOf`.

**Tech Stack:** Next.js (versi terbaru dari `create-next-app`), TypeScript, Tailwind + shadcn/ui, PostgreSQL (Neon), Prisma, iron-session, qrcode, Vitest, Playwright, Midtrans Core API (sandbox).

**Spec:** `docs/superpowers/specs/2026-12-04-barber-bagi-hasil-design.md`. Baca spec ini bersama rencana.

## Global Constraints

- Uang dalam **Rupiah integer**, tanpa desimal. Format tampilan: `Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 })`.
- Zona waktu **Asia/Jakarta (UTC+7, tanpa DST)**. "Hari" dan "minggu" mengikuti WIB. Minggu dihitung Senin 00:00 sampai Senin berikutnya 00:00 WIB.
- Bagi hasil default barber **40%**, disimpan di `Barber.sharePct` dan disalin ke setiap transaksi. Bagian barber `Math.floor`, sisanya untuk pemilik.
- Bagi hasil dihitung dari **harga kotor**. MDR QRIS (`QRIS_MDR_PERCENT`, default `0.7`) ditanggung pemilik dan disimpan di `Transaction.feeRp`.
- QRIS kedaluwarsa **15 menit**.
- Pencocokan check-in dengan transaksi memakai jendela **±90 menit** (batasnya inklusif), dengan barber yang sama.
- Check-in: maksimal **1 per nomor HP per 3 jam**, dan **20 per IP per jam per shop**.
- Kode penukaran: **4 digit**, berlaku **3 jam**, terikat ke barber. Stempel untuk gratis default **10** (`Shop.stampsForFree`).
- Nomor HP disimpan dalam bentuk ternormalisasi `08…`, dan ditampilkan tersamar `0812****7890`.
- Shop demo dihapus setelah **24 jam tidak aktif**. Pembuatan shop maksimal **5 per IP per jam**. Seed harus selesai **di bawah 2 detik**.
- Teks UI dalam **Bahasa Indonesia**. Teks selisih harus netral, pakai "Perlu dicek" dan jangan pernah kata "curang".
- Transaksi `PAID` tidak bisa diubah barber. Pembatalan (`VOIDED`) hanya oleh pemilik dengan alasan wajib, dan tercatat di `AuditLog`.

## Review Focus

1. **Notifikasi Midtrans dobel atau datang tidak berurutan** (settlement dua kali, atau settlement setelah expire). Ledger tidak boleh dobel, dan status final tidak boleh berubah. Tes ada di Task 8.
2. **Batas tengah malam WIB.** Transaksi 23:50 WIB dan check-in 00:20 hari berikutnya tetap berpasangan, dan hitungan harian memakai hari WIB, bukan UTC. Tes ada di Task 3 dan Task 4.
3. **Format nomor HP beragam** (`+62 812-…`, `62812…`, `0812…`) harus dianggap pelanggan yang sama. Tes ada di Task 4 dan Task 6.
4. **Cookie sesi menunjuk ke shop yang sudah dihapus cleanup.** Aplikasi membuat shop baru, tidak crash. Tes ada di Task 10.
5. **Kode penukaran dipakai dua kali, oleh barber lain, atau sudah kedaluwarsa.** Semuanya ditolak. Tes ada di Task 7.

---

## Struktur File

```
prisma/schema.prisma
src/domain/money.ts          computeShares, qrisFee, formatRupiah
src/domain/transaction.ts    TxStatus, PaymentMethod, canTransition, mapMidtransStatus
src/domain/time.ts           wibDayKey, wibDayRange, weekOf
src/domain/payout.ts         computeSettlement
src/domain/matching.ts       matchCheckIns, dailyGap
src/domain/customer.ts       normalizePhone, maskPhone, stampBalance, generateRedeemCode
src/server/db.ts             prisma client singleton
src/server/errors.ts         DomainError
src/server/audit.ts          audit()
src/server/ledger.ts         appendLedger, getBalances
src/server/checkins.ts       createCheckIn, getStampStatus, requestRedemption, consumeRedemption
src/server/transactions.ts   createTransaction, markPaid, voidTransaction, expireStaleTransactions
src/server/payment.ts        QrisGateway, getGateway, verifyMidtransSignature, handleMidtransNotification, buildSimulatedSettlement
src/server/periods.ts        listPeriods, closePeriod, markPeriodLinePaid, recordCashDeposit
src/server/reports.ts        getDashboard, getUnmatchedCheckIns
src/server/demo/build.ts     buildDemoData (murni)
src/server/demo/shop.ts      createDemoShop, cleanupInactiveShops, touchShop
src/server/session.ts        getSession, requireRole, ipHashFromHeaders
src/app/...                  halaman (Task 11–15)
tests/domain/*.test.ts       unit
tests/integration/*.test.ts  integrasi (Postgres)
tests/helpers/factory.ts     makeShop()
e2e/demo.spec.ts             Playwright smoke
```

---

### Task 1: Scaffold proyek & tooling

**Files:**
- Create: seluruh hasil `create-next-app`, `vitest.config.ts`, `.env.example`, `tests/domain/smoke.test.ts`

**Interfaces:**
- Produces: script `npm test` (Vitest, `tests/domain`), `npm run test:int` (Vitest, `tests/integration`, berurutan dan tidak paralel), `npm run build`, alias impor `@/` mengarah ke `src/`.

- [ ] **Step 1: Scaffold di folder sementara, lalu pindahkan ke root** (root sudah berisi `docs/`)

Run: `npx create-next-app@latest tmp-scaffold --ts --tailwind --eslint --app --src-dir --import-alias "@/*" --use-npm`, lalu pindahkan semua isi `tmp-scaffold/` (termasuk dotfile) ke root dan hapus `tmp-scaffold/`.

- [ ] **Step 2: Pasang dependensi**

Run: `npm i @prisma/client iron-session qrcode zod` lalu `npm i -D prisma vitest @types/qrcode @playwright/test dotenv`. Jalankan `npx shadcn@latest init`, lalu tambahkan komponen `button card input badge table dialog select tabs`.

- [ ] **Step 3: Tulis `vitest.config.ts`** dengan dua project: `unit` (`tests/domain/**`) dan `integration` (`tests/integration/**`, `fileParallelism: false`, `setupFiles: ['tests/helpers/setup-int.ts']`), serta alias `@` ke `src`. Tambahkan script `test` dan `test:int` di `package.json`.

- [ ] **Step 4: Tulis `.env.example`**

```
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/barber
DATABASE_URL_TEST=postgresql://postgres:postgres@localhost:5432/barber_test
SESSION_PASSWORD=ganti-dengan-minimal-32-karakter-acak
MIDTRANS_SERVER_KEY=            # kosong = gateway palsu (demo tanpa akun Midtrans)
MIDTRANS_IS_PRODUCTION=false
QRIS_MDR_PERCENT=0.7
CRON_SECRET=ganti
IP_HASH_SALT=ganti
```

- [ ] **Step 5: Tes asap** `tests/domain/smoke.test.ts` berisi `expect(1 + 1).toBe(2)`. Run: `npm test` lalu `npm run build`. Expected: keduanya PASS.

- [ ] **Step 6: Commit**

```bash
git init && git add -A && git commit -m "chore: scaffold Next.js + Vitest + shadcn"
```

---

### Task 2: Skema database & helper tes integrasi

**Files:**
- Create: `prisma/schema.prisma`, `src/server/db.ts`, `src/server/errors.ts`, `src/server/audit.ts`, `tests/helpers/setup-int.ts`, `tests/helpers/factory.ts`, `tests/integration/schema.test.ts`

**Interfaces:**
- Produces: model Prisma di bawah, `prisma` (dari `@/server/db`), `class DomainError extends Error { code: string }`, `audit(db: Prisma.TransactionClient | PrismaClient, e: { shopId: string; actor: string; action: string; entityId: string; data?: object }): Promise<void>`, `makeShop(opts?: { barbers?: number }): Promise<{ shopId: string; barberIds: string[]; potongId: string; jenggotId: string }>` (Potong rambut 50000 `isHaircut: true`, Cukur jenggot 25000, barber `sharePct` 40, aktif).
- Format actor: `'OWNER' | \`BARBER:${id}\` | 'CUSTOMER' | 'MIDTRANS' | 'SYSTEM'`.

Model (semua punya `shopId` dengan relasi ke `Shop`, `onDelete: Cascade`, id `cuid()`):

| Model | Field penting |
|---|---|
| `Shop` | `name`, `createdAt`, `lastActiveAt`, `creatorIpHash`, `stampsForFree Int @default(10)` |
| `Barber` | `name`, `photoUrl String?`, `sharePct Int @default(40)`, `active Boolean @default(true)` |
| `Service` | `name`, `priceRp Int`, `isHaircut Boolean @default(false)`, `active Boolean @default(true)` |
| `Transaction` | `barberId`, `status TxStatus`, `paymentMethod PaymentMethod`, `grossRp`, `discountRp`, `totalRp`, `barberSharePct`, `barberShareRp`, `ownerShareRp`, `feeRp @default(0)`, `qrString?`, `expiresAt?`, `paidAt?`, `createdAt`, `voidReason?`, `redemptionId String? @unique` |
| `TransactionLine` | `transactionId`, `serviceId`, `name`, `priceRp`, `discountRp @default(0)` |
| `Customer` | `phone`, `@@unique([shopId, phone])` |
| `CheckIn` | `customerId`, `barberId`, `at`, `ipHash` |
| `Redemption` | `customerId`, `barberId`, `code`, `createdAt`, `expiresAt`, `usedAt?` |
| `LedgerEntry` | `barberId`, `account LedgerAccount (SHARE, CASH)`, `kind LedgerKind (TX_SHARE, TX_CASH, VOID_SHARE, VOID_CASH, CASH_DEPOSIT, SETTLEMENT)`, `amountRp Int` (bertanda), `effectiveAt`, `transactionId?`, `periodCloseId?` |
| `PeriodClose` | `start`, `end`, `closedAt`, `@@unique([shopId, start])` |
| `PeriodCloseLine` | `periodCloseId`, `barberId`, `shareRp`, `cashHeldRp`, `payoutRp`, `debtRp`, `paidAt?` |
| `AuditLog` | `actor`, `action`, `entityId`, `data Json?`, `at` |

Enum: `TxStatus { PENDING PAID EXPIRED CANCELLED VOIDED }`, `PaymentMethod { QRIS CASH NONE }`. Tambahkan index pada `(shopId, createdAt)` untuk Transaction dan CheckIn, serta `(shopId, barberId, effectiveAt)` untuk LedgerEntry.

- [ ] **Step 1: Tulis tes** `tests/integration/schema.test.ts`

```ts
it('menghapus shop ikut menghapus semua datanya', async () => {
  const { shopId } = await makeShop()
  await prisma.shop.delete({ where: { id: shopId } })
  expect(await prisma.barber.count({ where: { shopId } })).toBe(0)
  expect(await prisma.service.count({ where: { shopId } })).toBe(0)
})
```

- [ ] **Step 2: Siapkan Postgres tes.** Pakai `docker run -d -p 5432:5432 -e POSTGRES_PASSWORD=postgres postgres:16`, atau branch Neon. Isi `.env.test` dengan `DATABASE_URL` = DB tes. `setup-int.ts` memuat `.env.test`, menjalankan `prisma db push --force-reset --skip-generate` sekali per run (pakai flag global), lalu `TRUNCATE ... CASCADE` semua tabel di `beforeEach`.
- [ ] **Step 3: Run** `npm run test:int`. Expected: FAIL (schema atau factory belum ada).
- [ ] **Step 4: Tulis skema, `db.ts` (singleton via `globalThis`), `errors.ts`, `audit.ts`, dan `factory.ts`.** Jalankan `npx prisma generate`. Kalau versi Prisma yang terpasang memakai `prisma.config.ts` atau generator `prisma-client`, ikuti konvensi versi itu.
- [ ] **Step 5: Run** `npm run test:int`. Expected: PASS.
- [ ] **Step 6: Commit** `feat: prisma schema + integration test harness`

---

### Task 3: Domain uang, status transaksi, waktu WIB, settlement

**Files:**
- Create: `src/domain/money.ts`, `src/domain/transaction.ts`, `src/domain/time.ts`, `src/domain/payout.ts`
- Test: `tests/domain/money.test.ts`, `tests/domain/time.test.ts`, `tests/domain/payout.test.ts`

**Interfaces:**
- Produces:
  - `type Line = { serviceId: string; name: string; priceRp: number }`
  - `computeShares(i: { lines: Line[]; discountRp: number; barberPct: number }): { grossRp: number; totalRp: number; barberShareRp: number; ownerShareRp: number }`. Rumusnya: gross = Σ harga, total = gross − diskon, barber = floor(gross × pct / 100), owner = total − barber.
  - `qrisFee(totalRp: number, mdrPercent: number): number` (`Math.round`)
  - `formatRupiah(rp: number): string`
  - `type TxStatus`, `type PaymentMethod` (string union, sama dengan enum Prisma), `canTransition(from: TxStatus, to: TxStatus): boolean`, `mapMidtransStatus(s: string): TxStatus | null`
  - `wibDayKey(d: Date): string` (`'YYYY-MM-DD'`), `wibDayRange(key: string): { start: Date; end: Date }`, `weekOf(d: Date): { start: Date; end: Date }`
  - `computeSettlement(shareRp: number, cashRp: number): { payoutRp: number; debtRp: number; shareSettleRp: number; cashSettleRp: number }`

- [ ] **Step 1: Tulis tes yang gagal**

```ts
// money.test.ts
const potong = { serviceId: 's1', name: 'Potong rambut', priceRp: 50000 }
const jenggot = { serviceId: 's2', name: 'Cukur jenggot', priceRp: 25000 }
it('60/40 dari harga kotor', () =>
  expect(computeShares({ lines: [potong], discountRp: 0, barberPct: 40 }))
    .toEqual({ grossRp: 50000, totalRp: 50000, barberShareRp: 20000, ownerShareRp: 30000 }))
it('bagian barber dibulatkan ke bawah', () => {
  const r = computeShares({ lines: [{ ...potong, priceRp: 33333 }], discountRp: 0, barberPct: 40 })
  expect([r.barberShareRp, r.ownerShareRp]).toEqual([13333, 20000])
})
it('potong gratis: barber tetap 40% harga normal, pemilik menanggung diskon', () =>
  expect(computeShares({ lines: [potong, jenggot], discountRp: 50000, barberPct: 40 }))
    .toEqual({ grossRp: 75000, totalRp: 25000, barberShareRp: 30000, ownerShareRp: -5000 }))
it('fee QRIS', () => { expect(qrisFee(50000, 0.7)).toBe(350); expect(qrisFee(33333, 0.7)).toBe(233) })
it('transisi status', () => {
  expect(canTransition('PENDING', 'PAID')).toBe(true)
  expect(canTransition('PAID', 'VOIDED')).toBe(true)
  expect(canTransition('PAID', 'PENDING')).toBe(false)
  expect(canTransition('EXPIRED', 'PAID')).toBe(false)
  expect(canTransition('VOIDED', 'PAID')).toBe(false)
})
it('status Midtrans', () => {
  expect(['settlement', 'capture', 'expire', 'cancel', 'deny', 'pending'].map(mapMidtransStatus))
    .toEqual(['PAID', 'PAID', 'EXPIRED', 'CANCELLED', 'CANCELLED', null])
})

// time.test.ts  (4 Des 2026 = Jumat)
it('hari WIB', () => {
  expect(wibDayKey(new Date('2026-12-03T17:30:00Z'))).toBe('2026-12-04')
  expect(wibDayKey(new Date('2026-12-04T16:59:59Z'))).toBe('2026-12-04')
  expect(wibDayRange('2026-12-04')).toEqual({ start: new Date('2026-12-03T17:00:00Z'), end: new Date('2026-12-04T17:00:00Z') })
})
it('minggu Senin–Minggu WIB', () => {
  expect(weekOf(new Date('2026-12-06T16:59:00Z')))
    .toEqual({ start: new Date('2026-11-29T17:00:00Z'), end: new Date('2026-12-06T17:00:00Z') })
  expect(weekOf(new Date('2026-12-06T17:00:00Z')).start).toEqual(new Date('2026-12-06T17:00:00Z'))
})

// payout.test.ts
it('payout positif', () => expect(computeSettlement(100000, 30000))
  .toEqual({ payoutRp: 70000, debtRp: 0, shareSettleRp: -100000, cashSettleRp: -30000 }))
it('barber berutang: utang terbawa sebagai saldo SHARE negatif', () => {
  const s = computeSettlement(20000, 50000)
  expect(s).toEqual({ payoutRp: 0, debtRp: 30000, shareSettleRp: -50000, cashSettleRp: -50000 })
  expect(20000 + s.shareSettleRp).toBe(-30000)
})
it('nol tetap nol (bukan -0)', () => expect(computeSettlement(0, 0))
  .toEqual({ payoutRp: 0, debtRp: 0, shareSettleRp: 0, cashSettleRp: 0 }))
```

- [ ] **Step 2: Run** `npm test`. Expected: FAIL (modul belum ada).
- [ ] **Step 3: Implementasi.** Waktu: geser ±7 jam lalu pakai getter `UTC`, tanpa library. Settlement: `payout = max(S−C,0)`, `debt = max(C−S,0)`, `shareSettle = −(payout + C)`, `cashSettle = −C`. Normalisasi `-0` jadi `0`.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(domain): money, status, WIB time, settlement`

---

### Task 4: Domain pencocokan & pelanggan

**Files:**
- Create: `src/domain/matching.ts`, `src/domain/customer.ts`
- Test: `tests/domain/matching.test.ts`, `tests/domain/customer.test.ts`

**Interfaces:**
- Consumes: `wibDayKey` (Task 3)
- Produces:
  - `type Ref = { id: string; barberId: string; at: Date }`
  - `matchCheckIns(checkIns: Ref[], txs: Ref[], windowMinutes = 90): { pairs: Map<string, string>; unmatchedCheckInIds: string[] }` (`pairs`: checkInId → txId)
  - `dailyGap(checkIns: Ref[], txs: Ref[], dayKey: string): { barberId: string; checkIns: number; transactions: number; gap: number }[]` (gap = checkIns − transactions)
  - `normalizePhone(raw: string): string | null`, `maskPhone(phone: string): string`
  - `stampBalance(i: { verified: number; reserved: number; stampsForFree: number }): { balance: number; canRedeem: boolean }`
  - `generateRedeemCode(rng: () => number = Math.random): string`

Algoritma pencocokan (greedy, selisih waktu terdekat dulu):

```ts
// kandidat: semua pasangan (c, t) dengan c.barberId === t.barberId dan |c.at - t.at| <= window
// urutkan: |dt| naik, lalu c.at naik, lalu t.at naik (deterministik)
// iterasi: ambil pasangan kalau c dan t sama-sama belum terpakai
```

- [ ] **Step 1: Tulis tes yang gagal**

```ts
const at = (s: string) => new Date(`2026-12-04T${s}:00+07:00`)
const c = (id: string, b: string, t: string) => ({ id, barberId: b, at: at(t) })
it('pasangan terdekat, satu transaksi untuk satu check-in', () => {
  const r = matchCheckIns([c('c1', 'A', '10:00'), c('c2', 'A', '10:05')], [c('t1', 'A', '10:30')])
  expect([...r.pairs]).toEqual([['c2', 't1']]); expect(r.unmatchedCheckInIds).toEqual(['c1'])
})
it('barber berbeda tidak berpasangan', () =>
  expect(matchCheckIns([c('c1', 'A', '10:00')], [c('t1', 'B', '10:00')]).unmatchedCheckInIds).toEqual(['c1']))
it('jendela 90 menit inklusif', () => {
  expect(matchCheckIns([c('c1', 'A', '10:00')], [c('t1', 'A', '11:30')]).pairs.size).toBe(1)
  expect(matchCheckIns([c('c1', 'A', '10:00')], [c('t1', 'A', '11:31')]).pairs.size).toBe(0)
})
it('melewati tengah malam WIB', () => {
  const ci = { id: 'c1', barberId: 'A', at: new Date('2026-12-04T23:50:00+07:00') }
  const tx = { id: 't1', barberId: 'A', at: new Date('2026-12-05T00:20:00+07:00') }
  expect(matchCheckIns([ci], [tx]).pairs.get('c1')).toBe('t1')
})
it('dailyGap per hari WIB', () => {
  const g = dailyGap([c('c1', 'B', '09:00'), c('c2', 'B', '10:00'), c('c3', 'B', '11:00')],
    [c('t1', 'B', '09:10'), c('t2', 'B', '10:10'), { id: 't3', barberId: 'B', at: new Date('2026-12-03T23:59:00+07:00') }], '2026-12-04')
  expect(g).toEqual([{ barberId: 'B', checkIns: 3, transactions: 2, gap: 1 }])
})

// customer.test.ts
it('normalisasi nomor HP', () => {
  for (const raw of ['+62 812-3456-7890', '6281234567890', '081234567890', '0812 3456 7890'])
    expect(normalizePhone(raw)).toBe('081234567890')
  expect(normalizePhone('abc')).toBeNull(); expect(normalizePhone('0812')).toBeNull()
})
it('samarkan', () => expect(maskPhone('081234567890')).toBe('0812****7890'))
it('saldo stempel', () => {
  expect(stampBalance({ verified: 12, reserved: 1, stampsForFree: 10 })).toEqual({ balance: 2, canRedeem: false })
  expect(stampBalance({ verified: 10, reserved: 0, stampsForFree: 10 })).toEqual({ balance: 10, canRedeem: true })
})
it('kode 4 digit', () => expect(generateRedeemCode(() => 0.0042)).toBe('0042'))
```

Nomor HP valid: setelah normalisasi berawalan `08`, panjang total 10–13 digit.

- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implementasi** sesuai interface dan algoritma di atas.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(domain): check-in matching, phone, stamps`

---

### Task 5: Ledger & saldo

**Files:**
- Create: `src/server/ledger.ts`
- Test: `tests/integration/ledger.test.ts`

**Interfaces:**
- Produces:
  - `type LedgerInput = { shopId: string; barberId: string; account: 'SHARE' | 'CASH'; kind: LedgerKind; amountRp: number; effectiveAt: Date; transactionId?: string; periodCloseId?: string }`
  - `appendLedger(db: Prisma.TransactionClient, entries: LedgerInput[]): Promise<void>`. Entri dengan `amountRp === 0` dilewati.
  - `getBalances(shopId: string, asOf: Date): Promise<Map<string, { shareRp: number; cashRp: number }>>`. Isinya jumlah entri dengan `effectiveAt < asOf`, dan semua barber shop selalu ada di map (bernilai 0 kalau belum punya entri).

- [ ] **Step 1: Tulis tes**

```ts
it('saldo hanya menghitung entri sebelum asOf', async () => {
  const { shopId, barberIds: [b] } = await makeShop()
  await prisma.$transaction(tx => appendLedger(tx, [
    { shopId, barberId: b, account: 'SHARE', kind: 'TX_SHARE', amountRp: 20000, effectiveAt: new Date('2026-12-01T03:00:00Z') },
    { shopId, barberId: b, account: 'CASH', kind: 'TX_CASH', amountRp: 50000, effectiveAt: new Date('2026-12-01T03:00:00Z') },
    { shopId, barberId: b, account: 'SHARE', kind: 'TX_SHARE', amountRp: 10000, effectiveAt: new Date('2026-12-08T03:00:00Z') },
  ]))
  expect((await getBalances(shopId, new Date('2026-12-06T17:00:00Z'))).get(b)).toEqual({ shareRp: 20000, cashRp: 50000 })
})
it('barber tanpa entri bernilai 0', async () => {
  const { shopId, barberIds } = await makeShop({ barbers: 2 })
  expect((await getBalances(shopId, new Date())).get(barberIds[1])).toEqual({ shareRp: 0, cashRp: 0 })
})
```

- [ ] **Step 2: Run** `npm run test:int`. Expected: FAIL.
- [ ] **Step 3: Implementasi.** Pakai `groupBy` Prisma per `barberId` dan `account`.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: append-only ledger + balances`

---

### Task 6: Check-in & stempel

**Files:**
- Create: `src/server/checkins.ts` (bagian check-in dan status stempel)
- Test: `tests/integration/checkins.test.ts`

**Interfaces:**
- Consumes: `normalizePhone`, `stampBalance`, `matchCheckIns` (Task 4)
- Produces:
  - `createCheckIn(i: { shopId: string; rawPhone: string; barberId: string; ipHash: string; now: Date }): Promise<{ ok: true; status: StampStatus } | { ok: false; reason: 'INVALID_PHONE' | 'TOO_SOON' | 'RATE_LIMITED' | 'BARBER_INACTIVE' }>`
  - `type StampStatus = { totalStamps: number; verifiedStamps: number; balance: number; canRedeem: boolean; stampsForFree: number }`. `totalStamps` = jumlah check-in − (penukaran terpakai atau aktif × stampsForFree), minimum 0. `verifiedStamps` = jumlah check-in yang berpasangan. `balance` dan `canRedeem` berasal dari `stampBalance({ verified, reserved, stampsForFree })`. `reserved` = penukaran yang `usedAt` terisi, atau yang `expiresAt > now`.
  - `getStampStatus(shopId: string, phone: string, now: Date): Promise<StampStatus>`. Pencocokan dihitung atas semua check-in dan transaksi `PAID` milik shop dalam 60 hari terakhir.
  - `getVerifiedCheckInIds(shopId: string, since: Date): Promise<Set<string>>` dipakai bersama oleh fungsi lain.

- [ ] **Step 1: Tulis tes**

```ts
it('format nomor berbeda = pelanggan yang sama, check-in kedua dalam 3 jam ditolak', async () => {
  const { shopId, barberIds: [b] } = await makeShop()
  const now = new Date('2026-12-04T03:00:00Z')
  expect((await createCheckIn({ shopId, rawPhone: '+62 812-3456-7890', barberId: b, ipHash: 'x', now })).ok).toBe(true)
  const r = await createCheckIn({ shopId, rawPhone: '081234567890', barberId: b, ipHash: 'x', now: new Date(+now + 2 * 3600e3) })
  expect(r).toEqual({ ok: false, reason: 'TOO_SOON' })
  expect(await prisma.customer.count({ where: { shopId } })).toBe(1)
})
it('nomor tidak valid & barber nonaktif ditolak', ...)          // reason INVALID_PHONE / BARBER_INACTIVE
it('lebih dari 20 check-in per IP per jam → RATE_LIMITED', ...)  // 20 nomor berbeda lolos, ke-21 ditolak
it('stempel terverifikasi hanya yang punya pasangan transaksi PAID', async () => {
  // 2 check-in; satu transaksi PAID milik barber yang sama 10 menit setelah check-in pertama (insert langsung via prisma)
  // getStampStatus → { totalStamps: 2, verifiedStamps: 1, balance: 1, canRedeem: false, stampsForFree: 10 }
})
```

- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implementasi.** `Customer` di-upsert dengan kunci `(shopId, phone)`.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: customer check-in + stamp status`

---

### Task 7: Transaksi, penukaran gratis, pembatalan

**Files:**
- Create: `src/server/transactions.ts`. Modify: `src/server/checkins.ts` (tambah `requestRedemption`, `consumeRedemption`), `src/server/payment.ts` (bagian `QrisGateway` dan gateway palsu saja)
- Test: `tests/integration/transactions.test.ts`, `tests/integration/redemption.test.ts`

**Interfaces:**
- Consumes: `computeShares`, `qrisFee`, `canTransition` (Task 3), `appendLedger` (Task 5), `getStampStatus` (Task 6), `audit` (Task 2)
- Produces:
  - `requestRedemption(i: { shopId: string; rawPhone: string; barberId: string; now: Date }): Promise<{ ok: true; code: string; expiresAt: Date } | { ok: false; reason: 'INVALID_PHONE' | 'NOT_ENOUGH_STAMPS' }>`. Berlaku 3 jam. Kalau masih ada penukaran aktif yang belum dipakai untuk nomor itu, kembalikan penukaran yang sama.
  - `consumeRedemption(db: Prisma.TransactionClient, i: { shopId: string; barberId: string; code: string; now: Date }): Promise<{ id: string }>`. Kalau gagal, lempar `DomainError` dengan code `'INVALID_CODE' | 'EXPIRED' | 'USED' | 'WRONG_BARBER'`. Pakai `updateMany where usedAt null` supaya dua pemakaian bersamaan tetap hanya satu yang berhasil.
  - `interface QrisGateway { createQrisCharge(o: { orderId: string; amountRp: number; expiryMinutes: number }): Promise<{ qrString: string }> }`, `getGateway(): QrisGateway`. Kalau `MIDTRANS_SERVER_KEY` kosong, `getGateway` memakai gateway palsu yang mengembalikan `qrString: 'DEMO-QRIS-' + orderId`. Implementasi Midtrans menyusul di Task 8.
  - `createTransaction(i: { shopId: string; barberId: string; serviceIds: string[]; paymentMethod: 'QRIS' | 'CASH'; redeemCode?: string; now: Date }): Promise<{ id: string; status: TxStatus; totalRp: number; qrString: string | null }>`
    - Layanan harus aktif dan milik shop. Kalau tidak, `DomainError('INVALID_SERVICE')`. Daftar kosong menghasilkan `DomainError('EMPTY')`.
    - Kalau `redeemCode` ada: panggil `consumeRedemption`, lalu diskon = harga baris `isHaircut` pertama. Kalau tidak ada baris haircut, `DomainError('NO_HAIRCUT_LINE')`.
    - `totalRp === 0` menghasilkan `paymentMethod NONE` dan langsung `PAID`. `CASH` langsung `PAID`. `QRIS` menjadi `PENDING`, dengan `expiresAt = now + 15 menit`, lalu memanggil gateway.
  - `markPaid(db: Prisma.TransactionClient, txId: string, now: Date): Promise<boolean>`. Fungsi ini mengubah `PENDING` menjadi `PAID` lewat `updateMany where status PENDING`. Kalau berhasil, tulis ledger `TX_SHARE +barberShareRp`, `TX_CASH +totalRp` (hanya untuk CASH), dan `feeRp` (hanya QRIS). Kembalikan `false` kalau tidak ada yang berubah. `createTransaction` memakai fungsi ini untuk CASH dan NONE.
  - `voidTransaction(i: { shopId: string; txId: string; reason: string; now: Date }): Promise<void>`. Hanya untuk `PAID`. Alasan wajib (setelah trim). Fungsi ini menulis `VOID_SHARE −barberShareRp` dan, untuk CASH, `VOID_CASH −totalRp` dengan `effectiveAt = now`, ditambah audit `TX_VOID` dengan actor `OWNER`. Error: `REASON_REQUIRED`, `NOT_PAID`.
  - `expireStaleTransactions(shopId: string, now: Date): Promise<number>`. Mengubah `PENDING` dengan `expiresAt <= now` menjadi `EXPIRED`.

- [ ] **Step 1: Tulis tes**

```ts
it('tunai: PAID, ledger share 20000 & cash 50000', async () => {
  const { shopId, barberIds: [b], potongId } = await makeShop()
  const t = await createTransaction({ shopId, barberId: b, serviceIds: [potongId], paymentMethod: 'CASH', now })
  expect(t.status).toBe('PAID')
  expect((await getBalances(shopId, new Date(+now + 1))).get(b)).toEqual({ shareRp: 20000, cashRp: 50000 })
})
it('QRIS: PENDING, punya qrString, kedaluwarsa 15 menit, belum ada ledger', ...)
it('markPaid dua kali hanya menulis ledger sekali', ...)            // kedua kali return false
it('layanan shop lain → INVALID_SERVICE', ...)
it('void tunai membalik share & cash; tanpa alasan ditolak', ...)    // saldo kembali 0, ada AuditLog TX_VOID
it('expireStaleTransactions mengubah PENDING lewat waktu jadi EXPIRED', ...)

// redemption.test.ts — helper: buat 10 check-in terverifikasi (insert check-in + transaksi PAID berpasangan)
it('penukaran: potong gratis + jenggot dibayar tunai', async () => {
  const r = await requestRedemption({ shopId, rawPhone: '081234567890', barberId: b, now })
  const t = await createTransaction({ shopId, barberId: b, serviceIds: [potongId, jenggotId], paymentMethod: 'CASH', redeemCode: r.code, now })
  expect(await prisma.transaction.findUnique({ where: { id: t.id } })).toMatchObject(
    { discountRp: 50000, totalRp: 25000, barberShareRp: 30000, ownerShareRp: -5000, paymentMethod: 'CASH', status: 'PAID' })
})
it('hanya potong gratis → NONE, PAID, total 0', ...)
it('kode dipakai dua kali → USED', ...)
it('kode barber lain → WRONG_BARBER', ...)
it('kode lewat 3 jam → EXPIRED', ...)
it('stempel kurang → NOT_ENOUGH_STAMPS', ...)
```

- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implementasi.** Semua penulisan berjalan di dalam satu `prisma.$transaction`.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: transactions, member redemption, void`

---

### Task 8: Midtrans QRIS & webhook

**Files:**
- Modify: `src/server/payment.ts`. Create: `src/app/api/midtrans/notification/route.ts`
- Test: `tests/integration/payment.test.ts`, `tests/domain/signature.test.ts`

**Interfaces:**
- Consumes: `markPaid`, `getGateway` (Task 7), `mapMidtransStatus`, `canTransition` (Task 3)
- Produces:
  - `type MidtransNotification = { order_id: string; status_code: string; gross_amount: string; transaction_status: string; signature_key: string }`
  - `serverKey(): string`. Nilainya `MIDTRANS_SERVER_KEY`, atau `'demo-server-key'` kalau kosong.
  - `verifyMidtransSignature(n: MidtransNotification, key: string): boolean`. Rumusnya `sha512(order_id + status_code + gross_amount + key)` dalam hex.
  - `handleMidtransNotification(n: MidtransNotification, now: Date): Promise<'applied' | 'ignored'>`. Status `PAID` memanggil `markPaid`. `EXPIRED` dan `CANCELLED` hanya diterapkan dari `PENDING`. Selain itu `'ignored'`. Fungsi ini juga mengecek `gross_amount` (dibaca sebagai angka) sama dengan `totalRp`. Kalau tidak sama, `'ignored'`.
  - `buildSimulatedSettlement(tx: { id: string; totalRp: number }): MidtransNotification`. Hasilnya `status_code '200'`, `gross_amount` berformat `` `${totalRp}.00` ``, ditandatangani dengan `serverKey()`.
  - Gateway Midtrans: `POST {base}/v2/charge`, dengan `base` = `https://api.sandbox.midtrans.com`, atau `https://api.midtrans.com` kalau `MIDTRANS_IS_PRODUCTION=true`. Auth Basic memakai `base64(serverKey + ':')`. Body:
    `{ payment_type: 'qris', transaction_details: { order_id, gross_amount }, qris: { acquirer: 'gopay' }, custom_expiry: { expiry_duration: 15, unit: 'minute' } }`. `qrString` diambil dari `qr_string` di respons.
  - Route `POST /api/midtrans/notification`: signature salah dibalas `401`, selain itu `200 { result }`.

- [ ] **Step 1: Tulis tes**

```ts
it('signature valid / tidak valid', ...)   // vektor dibuat dengan node:crypto di tes
it('settlement → PAID + ledger; settlement kedua → ignored, ledger tidak dobel', ...)
it('settlement setelah expire → ignored, status tetap EXPIRED', ...)
it('gross_amount tidak cocok → ignored', ...)
it('buildSimulatedSettlement lolos verifikasi dan membuat PAID', ...)
```

- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implementasi.**
- [ ] **Step 4: Run.** Expected: PASS. Tes integrasi selalu memakai gateway palsu (`MIDTRANS_SERVER_KEY` kosong di `.env.test`).
- [ ] **Step 5: Commit** `feat: Midtrans QRIS charge + verified webhook`

---

### Task 9: Periode bagi hasil & setoran tunai

**Files:**
- Create: `src/server/periods.ts`
- Test: `tests/integration/periods.test.ts`

**Interfaces:**
- Consumes: `weekOf`, `computeSettlement` (Task 3), `getBalances`, `appendLedger` (Task 5), `voidTransaction` (Task 7)
- Produces:
  - `recordCashDeposit(i: { shopId: string; barberId: string; amountRp: number; now: Date }): Promise<void>`. Menulis `CASH_DEPOSIT −amount` dan audit. Error: `INVALID_AMOUNT` (≤0) dan `EXCEEDS_BALANCE` (lebih dari saldo cash saat ini).
  - `closePeriod(i: { shopId: string; weekStart: Date; now: Date }): Promise<{ id: string }>`. Langkahnya:
    1. Hitung `end = weekOf(weekStart).end`.
    2. Tolak dengan error `NOT_ENDED` (`now < end`), `ALREADY_CLOSED`, atau `PREVIOUS_OPEN`. `PREVIOUS_OPEN` terjadi kalau sudah ada penutupan sebelumnya, tapi `end` penutupan terakhir ≠ `start` minggu ini.
    3. Ambil saldo `getBalances(shopId, end)`, lalu untuk setiap barber jalankan `computeSettlement`.
    4. Simpan `PeriodClose` dan `PeriodCloseLine`.
    5. Tulis entri `SETTLEMENT` (SHARE dan CASH) dengan `effectiveAt = end` dan `periodCloseId`.
    6. Catat audit `PERIOD_CLOSE`.
  - `markPeriodLinePaid(i: { shopId: string; lineId: string; now: Date }): Promise<void>`
  - `listPeriods(shopId: string, now: Date): Promise<{ start: Date; end: Date; closed: boolean; closeId?: string; lines: { barberId: string; name: string; shareRp: number; cashHeldRp: number; payoutRp: number; debtRp: number; paidAt: Date | null }[] }[]>`. Mengembalikan minggu berjalan (angka sementara dari `getBalances(shopId, now)`) ditambah 8 penutupan terakhir.

- [ ] **Step 1: Tulis tes**

```ts
it('tutup minggu: payout = share − cash, saldo minggu berikutnya mulai dari 0', ...)
  // Selasa 1 Des: tunai 50000 (share 20000, cash 50000) + QRIS PAID 100000 (share 40000)
  // close weekStart 2026-11-29T17:00Z, now 2026-12-07T02:00Z → line { shareRp: 60000, cashHeldRp: 50000, payoutRp: 10000, debtRp: 0 }
  // getBalances(asOf = 2026-12-13T17:00Z) → { shareRp: 0, cashRp: 0 }
it('utang barber terbawa ke minggu berikutnya', ...)     // hanya tunai: share 20000, cash 50000 → debt 30000, saldo SHARE berikutnya -30000
it('void transaksi dari minggu yang sudah ditutup masuk ke minggu berjalan, snapshot tidak berubah', ...)
it('NOT_ENDED, ALREADY_CLOSED, PREVIOUS_OPEN', ...)
it('setoran melebihi saldo tunai → EXCEEDS_BALANCE; setoran valid mengurangi cash', ...)
```

- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implementasi.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: weekly payout periods + cash deposits`

---

### Task 10: Data demo, sesi, dan pembersihan

**Files:**
- Create: `src/server/demo/build.ts`, `src/server/demo/shop.ts`, `src/server/session.ts`, `src/app/api/cron/cleanup/route.ts`, `vercel.json`
- Test: `tests/domain/demo-build.test.ts`, `tests/integration/demo.test.ts`

**Interfaces:**
- Consumes: semua domain, `closePeriod`-style settlement (pakai `computeSettlement` langsung di builder)
- Produces:
  - `buildDemoData(now: Date, seed: number): DemoData`. Fungsi murni dengan RNG deterministik (mulberry32). Hasilnya array siap `createMany` untuk barber, layanan, pelanggan, check-in, transaksi, baris, ledger, dan penutupan periode, dengan id yang sudah dibuat di builder.
    - Barber: **Andi, Budi, Candra** (40%). Layanan: Potong rambut 50000 (haircut), Potong + keramas 65000 (haircut), Cukur jenggot 25000, Hair coloring 150000.
    - Data 30 hari ke belakang, termasuk hari ini sampai jam `now`. Setiap barber melayani 6–12 pelanggan per hari dari jam 10.00 sampai 21.00 WIB. Pembayaran 60% QRIS (`PAID` + fee) dan 40% tunai. Sekitar 50% pelanggan check-in 0–15 menit sebelum transaksi.
    - **Budi**: setiap hari, termasuk hari ini, ada 2–3 pelanggan yang check-in tapi tidak punya transaksi (tunai yang tidak dicatat).
    - Satu pelanggan "langganan" punya ≥10 check-in terverifikasi, supaya alur penukaran bisa dicoba.
    - Semua minggu sebelum minggu berjalan sudah ditutup, lengkap dengan entri `SETTLEMENT`. Ada setoran tunai mingguan.
  - `createDemoShop(i: { now: Date; ipHash: string }): Promise<string>`. Memakai `createMany` dalam satu `$transaction`. Kalau shop dari IP yang sama dalam 1 jam terakhir sudah ≥5, `DomainError('DEMO_LIMIT')`.
  - `touchShop(shopId: string, now: Date): Promise<void>`. Memperbarui `lastActiveAt` paling sering 10 menit sekali.
  - `cleanupInactiveShops(now: Date): Promise<number>`. Menghapus shop dengan `lastActiveAt < now − 24 jam`.
  - `type SessionData = { shopId?: string; role?: 'OWNER' | 'BARBER' | 'CUSTOMER'; barberId?: string }`, `getSession()` (iron-session, cookie `barber_demo`), `requireRole(role): Promise<{ shopId: string; barberId?: string }>`. Kalau shop di sesi sudah tidak ada atau role tidak cocok, `redirect('/')`. `ipHashFromHeaders(h: Headers): string` menghitung sha256 dari IP pertama `x-forwarded-for` + `IP_HASH_SALT`.
  - `enterDemo(role, barberId?)`, server action di `src/app/actions/demo.ts`. Kalau sesi belum punya shop atau shop-nya sudah dihapus, buat shop baru. Simpan role, dan untuk barber pakai `barberId` (default barber pertama). Lalu redirect ke `/owner`, `/barber`, atau `/checkin`.
  - Cron `GET /api/cron/cleanup` wajib header `Authorization: Bearer ${CRON_SECRET}`. `vercel.json` menjadwalkannya harian.

- [ ] **Step 1: Tulis tes**

```ts
// demo-build.test.ts
const now = new Date('2026-12-04T08:00:00Z') // 15:00 WIB
it('deterministik', () => expect(buildDemoData(now, 1)).toEqual(buildDemoData(now, 1)))
it('Budi punya check-in tanpa pasangan hari ini, Andi & Candra tidak', () => {
  const d = buildDemoData(now, 1)
  const gaps = dailyGap(refsOf(d.checkIns), refsOf(d.transactions.filter(t => t.status === 'PAID')), '2026-12-04')
  expect(gaps.find(g => g.barberId === d.barbers.budi.id)!.gap).toBeGreaterThanOrEqual(2)
  expect(gaps.filter(g => g.barberId !== d.barbers.budi.id).every(g => g.gap <= 0)).toBe(true)
})
it('ledger konsisten: saldo setelah settlement minggu lalu = 0 sebelum minggu berjalan', ...)
it('ada pelanggan dengan ≥10 check-in terverifikasi', ...)

// demo.test.ts
it('createDemoShop < 2 detik', async () => {
  const t0 = performance.now(); await createDemoShop({ now: new Date(), ipHash: 'a' })
  expect(performance.now() - t0).toBeLessThan(2000)
})
it('shop ke-6 dari IP yang sama dalam 1 jam → DEMO_LIMIT', ...)
it('cleanup menghapus shop tidak aktif > 24 jam saja', ...)
it('sesi dengan shopId yang sudah dihapus → enterDemo membuat shop baru', ...)  // panggil logika inti `resolveShopForSession(session, ipHash, now)` yang diekspor dari shop.ts
```

- [ ] **Step 2: Run** `npm test` dan `npm run test:int`. Expected: FAIL.
- [ ] **Step 3: Implementasi.**
- [ ] **Step 4: Run.** Expected: PASS. Tes 2 detik dijalankan terhadap DB lokal. Di Neon, jalankan ulang setelah deploy di Task 15.
- [ ] **Step 5: Commit** `feat: per-visitor demo shop, session, cleanup cron`

---

### Task 11: UI Barber (PWA mobile)

**Files:**
- Create: `src/app/barber/layout.tsx`, `src/app/barber/page.tsx`, `src/app/barber/baru/page.tsx`, `src/app/barber/transaksi/[id]/page.tsx`, `src/app/barber/actions.ts`, `src/app/barber/status/[id]/route.ts`

**Interfaces:**
- Consumes: `requireRole('BARBER')`, `createTransaction`, `expireStaleTransactions`, `buildSimulatedSettlement`, `handleMidtransNotification`, `getBalances`, `formatRupiah`

Layout dioptimalkan untuk lebar 375px. Header menampilkan nama barber, pemilih "Ganti barber" (khusus demo), dan tautan "Ganti peran".

- [ ] **Step 1: `/barber`** menampilkan tiga kartu: "Bagianmu minggu ini" (saldo SHARE), "Tunai yang kamu pegang" (saldo CASH), dan "Hari ini: N potongan". Di bawahnya daftar transaksi hari ini (jam, layanan, cara bayar, status) dan tombol besar **"Transaksi baru"**.
- [ ] **Step 2: `/barber/baru`** berisi pilihan layanan dalam bentuk chip (bisa lebih dari satu, harga tampil dan tidak bisa diubah), pilihan cara bayar **QRIS / Tunai**, dan input opsional "Kode potong gratis". Total dihitung langsung. Saat dikirim, server action memanggil `createTransaction`. Kalau `DomainError`, tampilkan pesan Indonesia per code (contohnya `USED` → "Kode sudah dipakai").
- [ ] **Step 3: `/barber/transaksi/[id]`** untuk QRIS `PENDING` menampilkan QR (`qrcode` → data URL dari `qrString`), hitung mundur 15 menit, dan tombol **"Simulasikan pembayaran"** (tampil kalau `MIDTRANS_IS_PRODUCTION !== 'true'`). Komponen klien melakukan polling ke `/barber/status/[id]` setiap 3 detik. Kalau status sudah `PAID`, tampilkan "Pembayaran diterima ✓". Barber hanya bisa membuka transaksi miliknya, selain itu `notFound()`.
- [ ] **Step 4: Verifikasi.** Run `npm run build` (Expected: sukses). Lalu `npm run dev`. Dari `/` masuk sebagai Barber, buat transaksi tunai, buat QRIS, lalu Simulasikan. Status harus berubah jadi PAID dan saldo di `/barber` bertambah.
- [ ] **Step 5: Commit** `feat(ui): barber flow`

---

### Task 12: UI Pelanggan (check-in & tukar)

**Files:**
- Create: `src/app/checkin/page.tsx`, `src/app/checkin/actions.ts`

**Interfaces:**
- Consumes: `requireRole('CUSTOMER')` (tanpa sesi, redirect ke `/`), `createCheckIn`, `getStampStatus`, `requestRedemption`, `ipHashFromHeaders`

- [ ] **Step 1: Form** berisi input nomor HP, grid foto dan nama barber yang aktif, dan tombol **"Check-in"**.
- [ ] **Step 2: Hasil.** Tampilkan progres stempel, misalnya "7/10 stempel · 5 sudah terverifikasi". Kalau `canRedeem`, tampilkan tombol **"Tukar potong gratis"**. Setelah ditekan, tampilkan kode 4 digit dalam ukuran besar, nama barber, dan "Berlaku sampai HH:mm". Pesan error: `TOO_SOON` → "Kamu sudah check-in kurang dari 3 jam lalu", `INVALID_PHONE` → "Nomor HP tidak valid", `RATE_LIMITED` → "Terlalu banyak check-in, coba lagi nanti".
- [ ] **Step 3: Kotak bantuan demo** berisi tombol "Isi nomor pelanggan langganan" yang mengisi nomor pelanggan seed dengan ≥10 stempel.
- [ ] **Step 4: Verifikasi.** Run `npm run build` (Expected: sukses). Lalu di dev: check-in dengan nomor baru, lalu tukar dengan nomor langganan. Pakai kodenya di `/barber/baru` (barber yang sama), dan transaksi harus tercatat dengan diskon.
- [ ] **Step 5: Commit** `feat(ui): customer check-in + redemption`

---

### Task 13: Dashboard Pemilik & detail selisih

**Files:**
- Create: `src/server/reports.ts`, `src/app/owner/layout.tsx`, `src/app/owner/page.tsx`, `src/app/owner/selisih/page.tsx`
- Test: `tests/integration/reports.test.ts`

**Interfaces:**
- Consumes: `dailyGap`, `matchCheckIns`, `wibDayKey`, `wibDayRange`, `getBalances`, `maskPhone`, `expireStaleTransactions`, `touchShop`
- Produces:
  - `getDashboard(shopId: string, now: Date): Promise<{ dayKey: string; gaps: { barberId: string; name: string; checkIns: number; transactions: number; gap: number }[]; revenue: { qrisRp: number; cashRp: number; promoRp: number; feeRp: number }; cashHeld: { barberId: string; name: string; rp: number }[] }>`
  - `getUnmatchedCheckIns(shopId: string, dayKey: string): Promise<{ id: string; at: Date; barberName: string; phoneMasked: string }[]>`. Pencocokan memakai data dari `dayRange.start − 90 menit` sampai `dayRange.end + 90 menit`, lalu hanya check-in di hari itu yang ditampilkan.

- [ ] **Step 1: Tes** `reports.test.ts`: shop dengan 3 check-in Budi dan 2 transaksi PAID yang berpasangan menghasilkan `gaps` Budi `{ checkIns: 3, transactions: 2, gap: 1 }`. `getUnmatchedCheckIns` mengembalikan 1 baris dengan `phoneMasked` `0812****7890`. `revenue` memisahkan QRIS, tunai, dan promo (Σ `discountRp`).
- [ ] **Step 2: Run.** Expected: FAIL. **Step 3: Implementasi** `reports.ts`. **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: `/owner`** (layar pertama). Baris kartu per barber berisi "Check-in N · Tercatat M". Kalau `gap > 0`, kartu diberi border merah dan badge **"Perlu dicek: N pelanggan"** yang mengarah ke `/owner/selisih?tanggal=YYYY-MM-DD`. Di bawahnya: pendapatan hari ini (QRIS, Tunai, Promo, Biaya QRIS) dan tabel "Tunai dipegang". Navigasi samping/bawah: Dashboard, Transaksi, Tunai, Periode, Kelola, QR Kasir.
- [ ] **Step 6: `/owner/selisih`** berisi pemilih tanggal dan daftar check-in tanpa pasangan (jam, barber, nomor tersamar), dengan catatan "Bisa jadi pelanggan salah memilih barber. Cocokkan dengan barber terkait."
- [ ] **Step 7: Verifikasi.** Run `npm run build` (Expected: sukses). Di dev, masuk sebagai Pemilik dan pastikan kartu Budi merah.
- [ ] **Step 8: Commit** `feat(ui): owner dashboard + gap detail`

---

### Task 14: Halaman Pemilik: Transaksi, Tunai, Periode, Kelola, QR

**Files:**
- Create: `src/app/owner/transaksi/page.tsx`, `src/app/owner/tunai/page.tsx`, `src/app/owner/periode/page.tsx`, `src/app/owner/kelola/page.tsx`, `src/app/owner/qr/page.tsx`, `src/app/owner/actions.ts`
- Test: `tests/integration/owner-settings.test.ts`

**Interfaces:**
- Consumes: `voidTransaction`, `recordCashDeposit`, `listPeriods`, `closePeriod`, `markPeriodLinePaid`
- Produces (di `src/server/settings.ts`): `updateBarber(shopId, barberId, { name?: string; sharePct?: number; active?: boolean })` (sharePct 0–100 integer, selain itu `INVALID_PCT`), `upsertService(shopId, { id?: string; name: string; priceRp: number; isHaircut: boolean; active: boolean })` (`priceRp > 0`), `updateStampsForFree(shopId, n)` (1–50). Setiap perubahan dicatat di audit.

- [ ] **Step 1: Tes** `owner-settings.test.ts`: mengubah `sharePct` jadi 50 tidak mengubah `barberShareRp` transaksi lama, dan transaksi baru memakai 50%. `sharePct` 120 menghasilkan `INVALID_PCT`.
- [ ] **Step 2: Run.** Expected: FAIL. **Step 3: Implementasi** `settings.ts`. **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Halaman:**
  - `/owner/transaksi`: filter per tanggal dan barber. Baris yang `PAID` punya tombol **"Batalkan"** yang membuka dialog dengan alasan wajib. Transaksi `VOIDED` tampil dicoret beserta alasannya.
  - `/owner/tunai`: saldo per barber dan form "Catat setoran" (barber, jumlah), beserta riwayat setoran.
  - `/owner/periode`: daftar periode. Minggu berjalan diberi label "Sementara". Minggu yang sudah berakhir tapi belum ditutup punya tombol **"Tutup periode"**. Setiap baris barber berisi Bagian, Tunai dipegang, Dibayar, dan Utang, plus tombol "Tandai sudah dibayar". Setiap angka bisa diklik ke `/owner/transaksi` dengan filter periode dan barber.
  - `/owner/kelola`: barber (nama, %, aktif), layanan (nama, harga, haircut, aktif), dan stempel untuk gratis.
  - `/owner/qr`: QR besar yang mengarah ke `${origin}/checkin`, dengan judul "Scan untuk dapat stempel", siap dicetak.
- [ ] **Step 6: Verifikasi.** Run `npm run build` (Expected: sukses). Di dev: batalkan satu transaksi tunai (saldo tunai di `/owner/tunai` harus turun), catat setoran, lalu lihat periode minggu lalu yang sudah ditutup seed.
- [ ] **Step 7: Commit** `feat(ui): owner management pages`

---

### Task 15: Landing, Tentang, PWA, E2E, deploy

**Files:**
- Create/Modify: `src/app/page.tsx`, `src/app/tentang/page.tsx`, `src/app/manifest.ts`, ikon di `public/`, `README.md`, `e2e/demo.spec.ts`, `playwright.config.ts`

- [ ] **Step 1: Landing `/`** berisi satu kalimat masalah ("Barber terima tunai tapi tidak dicatat? Aplikasi ini mendeteksinya."), tiga tombol **Masuk sebagai Pemilik / Barber / Pelanggan** (memanggil `enterDemo`), dan teks kecil "Data demo milikmu sendiri, dihapus otomatis setelah 24 jam tidak aktif" plus tombol "Reset demo saya" (hapus shop di sesi lalu buat ulang).
- [ ] **Step 2: `/tentang`** menjelaskan masalah, cara kerja (dua sumber pencatatan), diagram alur sederhana, stack, dan keterbatasan (nomor tanpa OTP; versi produksi sebaiknya memakai QR yang berganti-ganti atau OTP). README berisi isi yang sama, ditambah cara menjalankan lokal, env, dan tes.
- [ ] **Step 3: PWA.** Lewat `manifest.ts`: `name` "Barber Bagi Hasil", `display: 'standalone'`, `start_url: '/'`, ikon 192 dan 512.
- [ ] **Step 4: E2E** `e2e/demo.spec.ts`. Buka `/`, klik "Masuk sebagai Pemilik", pastikan teks "Perlu dicek" terlihat. Klik "Ganti peran", lalu "Masuk sebagai Barber". Buat transaksi tunai Potong rambut, dan pastikan "Hari ini" bertambah 1. Run: `npx playwright test`. Expected: PASS.
- [ ] **Step 5: Deploy.** Buat DB Neon, set env di Vercel (tanpa `MIDTRANS_SERVER_KEY` kalau belum punya akun sandbox), lalu jalankan `npx prisma db push` ke Neon. Deploy, lalu cek manual:
  - di URL produksi, masuk sebagai Pemilik dan pastikan kartu Budi merah;
  - waktu buat shop di bawah 2 detik (lihat log fungsi);
  - Simulasikan pembayaran QRIS jalan.
  
  Kalau ada server key sandbox, isi dan atur URL notifikasi di dashboard Midtrans ke `/api/midtrans/notification`.
- [ ] **Step 6: Commit** `feat: landing, about, PWA, e2e, deploy docs`
