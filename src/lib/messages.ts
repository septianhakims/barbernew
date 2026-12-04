/** Pesan Bahasa Indonesia per kode DomainError / alasan penolakan. */
export const ERROR_MESSAGES: Record<string, string> = {
  EMPTY: 'Pilih minimal satu layanan',
  INVALID_SERVICE: 'Layanan tidak tersedia',
  BARBER_INACTIVE: 'Barber tidak aktif',
  NO_HAIRCUT_LINE: 'Kode potong gratis butuh layanan potong rambut',
  INVALID_CODE: 'Kode tidak ditemukan',
  EXPIRED: 'Kode sudah kedaluwarsa',
  USED: 'Kode sudah dipakai',
  WRONG_BARBER: 'Kode ini untuk barber lain',
  REASON_REQUIRED: 'Alasan wajib diisi',
  NOT_PAID: 'Hanya transaksi lunas yang bisa dibatalkan',
  INVALID_AMOUNT: 'Jumlah tidak valid',
  EXCEEDS_BALANCE: 'Jumlah melebihi tunai yang dipegang',
  NOT_ENDED: 'Minggu ini belum berakhir',
  ALREADY_CLOSED: 'Periode sudah ditutup',
  PREVIOUS_OPEN: 'Tutup dulu periode sebelumnya',
  INVALID_PCT: 'Persentase harus 0–100',
  INVALID_PRICE: 'Harga harus lebih dari 0',
  INVALID_STAMPS: 'Jumlah stempel harus 1–50',
  INVALID_NAME: 'Nama wajib diisi',
  NOT_FOUND: 'Data tidak ditemukan',
  INVALID_PHONE: 'Nomor HP tidak valid',
  TOO_SOON: 'Kamu sudah check-in kurang dari 3 jam lalu',
  RATE_LIMITED: 'Terlalu banyak check-in, coba lagi nanti',
  NOT_ENOUGH_STAMPS: 'Stempel belum cukup',
}

export function errorMessage(code: string): string {
  return ERROR_MESSAGES[code] ?? 'Terjadi kesalahan, coba lagi'
}

export const STATUS_LABEL: Record<string, string> = {
  PENDING: 'Menunggu bayar',
  PAID: 'Lunas',
  EXPIRED: 'Kedaluwarsa',
  CANCELLED: 'Dibatalkan',
  VOIDED: 'Dibatalkan pemilik',
}

export const METHOD_LABEL: Record<string, string> = { QRIS: 'QRIS', CASH: 'Tunai', NONE: 'Gratis' }

const timeFmt = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit' })
export const formatTime = (d: Date) => timeFmt.format(d)

const dateFmt = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', weekday: 'short', day: 'numeric', month: 'short' })
export const formatDate = (d: Date) => dateFmt.format(d)
