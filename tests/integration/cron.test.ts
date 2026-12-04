import { expect, it } from 'vitest'
import { GET } from '@/app/api/cron/cleanup/route'
import { prisma } from '@/server/db'

const req = (auth?: string) =>
  new Request('http://localhost/api/cron/cleanup', { headers: auth ? { authorization: auth } : {} })

it('cron cleanup wajib Bearer CRON_SECRET', async () => {
  const old = await prisma.shop.create({ data: { name: 'lama', creatorIpHash: 'x', lastActiveAt: new Date(Date.now() - 25 * 3600e3) } })
  expect((await GET(req())).status).toBe(401)
  expect((await GET(req('Bearer salah'))).status).toBe(401)
  const res = await GET(req(`Bearer ${process.env.CRON_SECRET}`))
  expect(res.status).toBe(200)
  expect(await res.json()).toEqual({ deleted: 1 })
  expect(await prisma.shop.findUnique({ where: { id: old.id } })).toBeNull()
})
