import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { missing } from "@/lib/trade";
import { audit } from "@/modules/audit/service";
import { assertRole } from "@/modules/users/policy";
import { withActor, type Actor } from "@/modules/users/repository";
import { z } from "zod";

export async function deadLetters(actor: Actor, skip: number, take: number) {
  assertRole(actor.role, ["ADMIN"]);
  const [summary, rows] = await db.$transaction(
    [
      db.$queryRaw<{ count: number; oldest: Date | null }[]>`
      SELECT count(*)::int AS count, min("deadAt") AS oldest FROM (
        SELECT "deadAt" FROM "EmailOutbox" WHERE "deadAt" IS NOT NULL
        UNION ALL
        SELECT "deadAt" FROM "StorageDeletion" WHERE "deadAt" IS NOT NULL
      ) AS failures`,
      db.$queryRaw<
        {
          id: string;
          kind: string;
          failedAt: Date;
          attempts: number;
          code: string;
        }[]
      >`
      SELECT * FROM (
        SELECT id::text, 'mail' AS kind, "deadAt" AS "failedAt", attempts, "failureCode" AS code
        FROM "EmailOutbox" WHERE "deadAt" IS NOT NULL
        UNION ALL
        SELECT md5(path), 'storage', "deadAt", attempts, "failureCode"
        FROM "StorageDeletion" WHERE "deadAt" IS NOT NULL
      ) AS failures ORDER BY "failedAt" DESC, kind, id LIMIT ${take} OFFSET ${skip}`,
    ],
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
  );
  return { summary: summary[0], rows };
}

export function replayStorageDeletion(actor: Actor, input: unknown) {
  assertRole(actor.role, ["ADMIN"]);
  const { id, reason } = z
    .object({
      id: z.string().regex(/^[a-f0-9]{32}$/),
      reason: z.string().trim().min(5).max(300),
    })
    .strict()
    .parse(input);
  return withActor(actor, async (tx) => {
    const changed = await tx.$executeRaw`
      UPDATE "StorageDeletion" SET "deadAt" = NULL, "availableAt" = NOW(),
        "attemptLimit" = attempts + 8, "failureCode" = NULL
      WHERE md5(path) = ${id} AND "deadAt" IS NOT NULL AND "leaseUntil" IS NULL`;
    if (!changed) missing("Dead letter");
    await audit(
      tx,
      actor.id,
      "STORAGE_DELETION_REQUEUED",
      "StorageDeletion",
      id,
      { reason },
    );
  });
}
