/** Normalisasi nomor HP Indonesia ke bentuk `08…` (10–13 digit). Null kalau tidak valid. */
export function normalizePhone(raw: string): string | null {
  const trimmed = raw.trim()
  if (!/^\+?[\d\s\-().]+$/.test(trimmed)) return null
  let digits = trimmed.replace(/\D/g, '')
  if (digits.startsWith('62')) digits = '0' + digits.slice(2)
  else if (digits.startsWith('8')) digits = '0' + digits
  if (!digits.startsWith('08')) return null
  if (digits.length < 10 || digits.length > 13) return null
  return digits
}

/** `081234567890` → `0812****7890` */
export function maskPhone(phone: string): string {
  if (phone.length <= 8) return phone
  return phone.slice(0, 4) + '*'.repeat(phone.length - 8) + phone.slice(-4)
}

/** reserved = jumlah penukaran yang sudah dipakai atau masih aktif. */
export function stampBalance(i: { verified: number; reserved: number; stampsForFree: number }) {
  const balance = Math.max(i.verified - i.reserved * i.stampsForFree, 0)
  return { balance, canRedeem: balance >= i.stampsForFree }
}

export function generateRedeemCode(rng: () => number = Math.random): string {
  return String(Math.floor(rng() * 10000) % 10000).padStart(4, '0')
}
