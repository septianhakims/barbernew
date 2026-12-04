import { getBarberTransaction } from '@/server/barber'
import { getSession } from '@/server/session'
import { expireStaleTransactions } from '@/server/transactions'

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const s = await getSession()
  if (!s.shopId || s.role !== 'BARBER' || !s.barberId) return Response.json({ error: 'unauthorized' }, { status: 401 })
  await expireStaleTransactions(s.shopId, new Date())
  const tx = await getBarberTransaction(s.shopId, s.barberId, id)
  if (!tx) return Response.json({ error: 'not found' }, { status: 404 })
  return Response.json({ status: tx.status })
}
