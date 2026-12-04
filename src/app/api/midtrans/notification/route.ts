import {
  handleMidtransNotification,
  serverKey,
  verifyMidtransSignature,
  type MidtransNotification,
} from '@/server/payment'

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as MidtransNotification | null
  if (!body || typeof body.order_id !== 'string' || !verifyMidtransSignature(body, serverKey())) {
    return Response.json({ error: 'invalid signature' }, { status: 401 })
  }
  const result = await handleMidtransNotification(body, new Date())
  return Response.json({ result })
}
