import { expect, it } from 'vitest'
import { prisma } from '@/server/db'
import { makeShop } from '../helpers/factory'

it('menghapus shop ikut menghapus semua datanya', async () => {
  const { shopId } = await makeShop()
  await prisma.shop.delete({ where: { id: shopId } })
  expect(await prisma.barber.count({ where: { shopId } })).toBe(0)
  expect(await prisma.service.count({ where: { shopId } })).toBe(0)
})
