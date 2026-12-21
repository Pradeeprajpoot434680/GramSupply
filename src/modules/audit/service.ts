import type { Prisma } from "@prisma/client";
export function audit(
  tx: Prisma.TransactionClient,
  actorId: string,
  action: string,
  entityType: string,
  entityId: string,
  metadata: Prisma.InputJsonObject = {},
) {
  return tx.auditLog.create({
    data: { actorId, action, entityType, entityId, metadata },
  });
}
