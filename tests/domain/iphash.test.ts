import { createHash } from 'node:crypto'
import { afterEach, expect, it, vi } from 'vitest'
import { ipHashFromHeaders } from '@/server/iphash'

afterEach(() => vi.unstubAllEnvs())

it('hash IP pertama x-forwarded-for + salt', () => {
  vi.stubEnv('IP_HASH_SALT', 'garam')
  const h = new Headers({ 'x-forwarded-for': ' 1.2.3.4 , 10.0.0.1' })
  expect(ipHashFromHeaders(h)).toBe(createHash('sha256').update('1.2.3.4' + 'garam').digest('hex'))
})

it('tanpa header → tetap konsisten (unknown)', () => {
  vi.stubEnv('IP_HASH_SALT', 'garam')
  expect(ipHashFromHeaders(new Headers())).toBe(createHash('sha256').update('unknown' + 'garam').digest('hex'))
})
