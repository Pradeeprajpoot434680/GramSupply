import type { Prisma } from "@prisma/client";
import { conflict } from "@/lib/trade";

export function queueStorageDeletion(
  tx: Prisma.TransactionClient,
  paths: string[],
) {
  if (!paths.length) return;
  return tx.storageDeletion.createMany({
    data: paths.map((path) => ({ path })),
    skipDuplicates: true,
  });
}

export async function commitStorageUpload(
  tx: Prisma.TransactionClient,
  path: string,
) {
  const removed = await tx.$executeRaw`
    DELETE FROM "StorageDeletion"
    WHERE path = ${path} AND attempts = 0 AND "deadAt" IS NULL AND "availableAt" > NOW()`;
  if (!removed) conflict("The upload expired. Upload the file again.");
}
