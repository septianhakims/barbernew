import { cleanupInactiveShops } from '@/server/demo/shop'

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return Response.json({ error: 'unauthorized' }, { status: 401 })
  }
  const deleted = await cleanupInactiveShops(new Date())
  return Response.json({ deleted })
}
