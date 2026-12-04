import type { Prisma, PrismaClient } from '@/generated/prisma/client'

export type Actor = 'OWNER' | `BARBER:${string}` | 'CUSTOMER' | 'MIDTRANS' | 'SYSTEM'

export async function audit(
  db: Prisma.TransactionClient | PrismaClient,
  e: { shopId: string; actor: Actor | string; action: string; entityId: string; data?: object },
): Promise<void> {
  await db.auditLog.create({
    data: {
      shopId: e.shopId,
      actor: e.actor,
      action: e.action,
      entityId: e.entityId,
      data: e.data as Prisma.InputJsonValue | undefined,
    },
  })
}
