// WIB = UTC+7 tanpa DST. Geser +7 jam lalu baca getter UTC.
const OFFSET_MS = 7 * 3600_000
const DAY_MS = 24 * 3600_000

export function wibDayKey(d: Date): string {
  return new Date(d.getTime() + OFFSET_MS).toISOString().slice(0, 10)
}

export function wibDayRange(key: string): { start: Date; end: Date } {
  const [y, m, d] = key.split('-').map(Number)
  const start = Date.UTC(y, m - 1, d) - OFFSET_MS
  return { start: new Date(start), end: new Date(start + DAY_MS) }
}

/** Minggu Senin 00:00 WIB sampai Senin berikutnya 00:00 WIB. */
export function weekOf(d: Date): { start: Date; end: Date } {
  const shifted = new Date(d.getTime() + OFFSET_MS)
  const sinceMonday = (shifted.getUTCDay() + 6) % 7
  const midnight = Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate())
  const start = midnight - sinceMonday * DAY_MS - OFFSET_MS
  return { start: new Date(start), end: new Date(start + 7 * DAY_MS) }
}
