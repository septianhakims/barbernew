'use server'

import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { prisma } from '@/server/db'
import { resolveShopForSession } from '@/server/demo/shop'
import { DomainError } from '@/server/errors'
import { getSession, ipHashFromHeaders, type Role } from '@/server/session'

const HOME: Record<Role, string> = { OWNER: '/owner', BARBER: '/barber', CUSTOMER: '/checkin' }

export async function enterDemo(role: Role, barberId?: string) {
  const session = await getSession()
  const ipHash = ipHashFromHeaders(await headers())
  let shopId: string
  try {
    shopId = await resolveShopForSession(session, ipHash, new Date())
  } catch (e) {
    if (e instanceof DomainError && e.code === 'DEMO_LIMIT') redirect('/?error=limit')
    throw e
  }
  session.shopId = shopId
  session.role = role
  session.barberId = undefined
  if (role === 'BARBER') {
    const barber =
      (barberId && (await prisma.barber.findFirst({ where: { id: barberId, shopId, active: true } }))) ||
      (await prisma.barber.findFirst({ where: { shopId, active: true }, orderBy: { name: 'asc' } }))
    session.barberId = barber?.id
  }
  await session.save()
  redirect(HOME[role])
}

/** Hapus shop demo di sesi lalu buat yang baru. */
export async function resetDemo() {
  const session = await getSession()
  if (session.shopId) await prisma.shop.deleteMany({ where: { id: session.shopId } })
  session.shopId = undefined
  session.role = undefined
  session.barberId = undefined
  const ipHash = ipHashFromHeaders(await headers())
  try {
    session.shopId = await resolveShopForSession({}, ipHash, new Date())
  } catch (e) {
    if (e instanceof DomainError && e.code === 'DEMO_LIMIT') {
      await session.save()
      redirect('/?error=limit')
    }
    throw e
  }
  await session.save()
  redirect('/?reset=1')
}
