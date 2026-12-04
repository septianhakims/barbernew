import { expect, it } from 'vitest'
import { weekOf, wibDayKey, wibDayRange } from '@/domain/time'

// 4 Des 2026 = Jumat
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
