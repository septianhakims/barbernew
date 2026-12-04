import { getIronSession, type SessionOptions } from 'iron-session'
import { io } from 'next/cache'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { prisma } from './db'
import { touchShop } from './demo/shop'

export { ipHashFromHeaders } from './iphash'

export type Role = 'OWNER' | 'BARBER' | 'CUSTOMER'
export type SessionData = { shopId?: string; role?: Role; barberId?: string }

export const sessionOptions: SessionOptions = {
  cookieName: 'barber_demo',
  password: process.env.SESSION_PASSWORD ?? '',
  cookieOptions: { secure: process.env.NODE_ENV === 'production', sameSite: 'lax', httpOnly: true },
}

export async function getSession() {
  const store = await cookies()
  // iron-session membaca Date.now(); tandai sebagai data per-request untuk Cache Components.
  await io()
  return getIronSession<SessionData>(store, sessionOptions)
}

/** Pastikan sesi punya shop yang masih ada dan role yang cocok. Kalau tidak, kembali ke landing. */
export async function requireRole(role: Role): Promise<{ shopId: string; barberId?: string }> {
  const s = await getSession()
  if (!s.shopId || s.role !== role) redirect('/')
  const shop = await prisma.shop.findUnique({ where: { id: s.shopId }, select: { id: true } })
  if (!shop) redirect('/')
  if (role === 'BARBER') {
    const barber = s.barberId
      ? await prisma.barber.findFirst({ where: { id: s.barberId, shopId: shop.id }, select: { id: true } })
      : null
    if (!barber) redirect('/')
  }
  await touchShop(shop.id, new Date())
  return { shopId: shop.id, barberId: role === 'BARBER' ? s.barberId : undefined }
}
