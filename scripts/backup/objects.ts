import type { Prisma } from "@prisma/client";
import { localStorageRequest } from "@/modules/storage/local";
import { storageObjectPath } from "@/modules/storage/supabase";
import { Readable } from "node:stream";
import { join } from "node:path";
import { aad, objectLimit, objectName } from "./manifest";
import { encrypt } from "./archive";

export function references(tx: Pick<Prisma.TransactionClient, "$queryRaw">) {
  return tx.$queryRaw<{ key: string }[]>`
    SELECT "storagePath" AS key FROM "TradeImage"
    UNION SELECT "storagePath" FROM "MasterProductImage"
    UNION SELECT "storageReference" FROM "DeliveryProof" WHERE "storageReference" IS NOT NULL
    UNION SELECT "attachmentReference" FROM "SupportMessage" WHERE "attachmentReference" IS NOT NULL
    ORDER BY key LIMIT 10001`;
}

export async function readSourceObjects(
  dir: string,
  id: string,
  keys: { key: string }[],
) {
  if (process.env.STORAGE_PROVIDER !== "local")
    throw new Error("Configure local SeaweedFS for this backup adapter.");
  if (keys.length > 10000)
    throw new Error("Reference inventory exceeds the local backup limit.");
  const objects = [];
  for (const [index, { key }] of keys.entries()) {
    storageObjectPath(key);
    const result = await localStorageRequest("GET", key);
    const reader = result.body?.getReader();
    if (!reader) throw new Error("A referenced object is unavailable.");
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      for (;;) {
        const item = await reader.read();
        if (item.done) break;
        size += item.value.byteLength;
        if (size > objectLimit) {
          await reader.cancel();
          throw new Error("A referenced object exceeds the supported size.");
        }
        chunks.push(item.value);
      }
    } finally {
      reader.releaseLock();
    }
    if (!size) throw new Error("A referenced object is empty.");
    const name = objectName(index);
    objects.push({
      key,
      ...(await encrypt(Readable.from(chunks), join(dir, name), aad(id, name))),
    });
  }
  return objects;
}
