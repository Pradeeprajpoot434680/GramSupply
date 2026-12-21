import { Prisma } from "@prisma/client";
import { setTimeout as delay } from "node:timers/promises";
import { operationalLog } from "@/modules/operations/log";
import { db } from "./db";

function isConcurrencyAbort(error: unknown) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    (error.code === "P2034" ||
      (error.code === "P2010" &&
        (error.meta?.code === "40001" || error.meta?.code === "40P01")))
  );
}

/** Use for callbacks with database effects only. The entire transaction can run again. */
export async function retryTransaction<T>(
  work: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  const deadline = performance.now() + 10_000;
  for (let attempt = 0; ; attempt++) {
    const remaining = Math.max(1, Math.floor(deadline - performance.now()));
    const maxWait = Math.min(2_000, Math.ceil(remaining / 3));
    try {
      return await db.$transaction(work, {
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
        maxWait,
        timeout: Math.max(1, Math.min(5_000, remaining - maxWait)),
      });
    } catch (error) {
      const backoff = 25 * 2 ** attempt + Math.floor(Math.random() * 25);
      if (
        !isConcurrencyAbort(error) ||
        attempt >= 2 ||
        performance.now() + backoff + 50 >= deadline
      )
        throw error;
      operationalLog("warn", "database_transaction_retry");
      await delay(backoff);
    }
  }
}
