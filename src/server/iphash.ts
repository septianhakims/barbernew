import { createHash } from 'node:crypto'

/** sha256(IP pertama di x-forwarded-for + IP_HASH_SALT). IP mentah tidak pernah disimpan. */
export function ipHashFromHeaders(h: Headers): string {
  const ip = h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip')?.trim() || 'unknown'
  return createHash('sha256').update(ip + (process.env.IP_HASH_SALT ?? '')).digest('hex')
}
