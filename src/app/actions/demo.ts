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
