import { processStorageDeletions } from "@/modules/storage/service";
import { createHash, timingSafeEqual } from "node:crypto";
import { paymentProvider } from "@/config/environment";
import { processEmailOutbox } from "@/modules/email/outbox";
import { reconcilePendingProviderPayments } from "@/modules/payments/razorpay";
import { reconcilePendingProviderRefunds } from "@/modules/payments/refunds";
import { operationalLog } from "./log";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { expireCheckouts } from "@/modules/checkout/service";
import { runDeliveryJobs } from "@/modules/deliveries/jobs";
import { reconcileLedger } from "@/modules/finance/settlements";

const definitions = {
  "expire-checkouts": {
    lock: 62101,
    run: async () => {
      const result = await expireCheckouts();
      return { processedCount: result.expired, failedCount: 0, result };
    },
  },
  delivery: {
    lock: 62102,
    run: async () => {
      const result = await runDeliveryJobs();
      return {
        processedCount:
          result.offered +
          result.expiredOffers +
          result.removedLocations +
          result.expiredCodes +
          result.releasedPayables +
          result.releasedEarnings,
        failedCount: result.ledgerDiscrepancies,
        result,
      };
    },
  },
  mail: {
    lock: 62104,
    run: async () => {
      const result = await processEmailOutbox();
      return {
        processedCount: result.processed,
        failedCount: result.failed,
        result,
      };
    },
  },
  "provider-reconciliation": {
    lock: 62105,
    run: async () => {
      const results =
        paymentProvider() === "razorpay"
          ? await Promise.all([
              reconcilePendingProviderPayments(),
              reconcilePendingProviderRefunds(),
            ])
          : [];
      return {
        processedCount: results.reduce((sum, row) => sum + row.processed, 0),
        failedCount: results.reduce((sum, row) => sum + row.failed, 0),
        result: { results },
      };
    },
  },
  "auth-retention": {
    lock: 62106,
    run: async () => {
      const counts = await db.$transaction([
        db.$executeRaw`DELETE FROM "AccountToken" WHERE id IN (SELECT id FROM "AccountToken" WHERE "expiresAt" < NOW() LIMIT 500)`,
        db.$executeRaw`DELETE FROM "LoginChallenge" WHERE id IN (SELECT id FROM "LoginChallenge" WHERE "expiresAt" < NOW() LIMIT 500)`,
        db.$executeRaw`DELETE FROM "WebSession" WHERE id IN (SELECT id FROM "WebSession" WHERE "expiresAt" < NOW() LIMIT 500)`,
        db.$executeRaw`DELETE FROM "MobileSession" WHERE "tokenHash" IN (SELECT "tokenHash" FROM "MobileSession" WHERE "expiresAt" < NOW() LIMIT 500)`,
        db.$executeRaw`DELETE FROM "EmailOutbox" WHERE id IN (SELECT id FROM "EmailOutbox" WHERE COALESCE("deadAt", "discardedAt", "sentAt") < NOW() - INTERVAL '30 days' LIMIT 500)`,
      ]);
      return {
        processedCount: counts.reduce((sum, count) => sum + count, 0),
        failedCount: 0,
        result: { counts },
      };
    },
  },
  "storage-cleanup": {
    lock: 62107,
    run: async () => {
      const result = await processStorageDeletions();
      return {
        processedCount: result.processed,
        failedCount: result.failed,
        result,
      };
    },
  },
  reconciliation: {
    lock: 62103,
    run: async () => {
      const issues = await reconcileLedger();
      return {
        processedCount: 0,
        failedCount: issues.length,
        result: { discrepancies: issues.length },
      };
    },
  },
};
export type JobName = keyof typeof definitions;
export const jobNames = Object.keys(definitions) as JobName[];
const digest = (value: string) => createHash("sha256").update(value).digest();
export function requireJobSecret(request: Request, secret: string | undefined) {
  if (
    !secret ||
    !timingSafeEqual(
      digest(request.headers.get("authorization") ?? ""),
      digest(`Bearer ${secret}`),
    )
  )
    throw new AppError("UNAUTHENTICATED", "Job authentication required.");
}
export async function executeJob(jobName: JobName) {
  const definition = definitions[jobName];
  const execution = await db.$transaction(async (tx) => {
    const [row] = await tx.$queryRaw<
      { locked: boolean }[]
    >`SELECT pg_try_advisory_xact_lock(${definition.lock}::bigint) AS locked`;
    if (!row.locked) return null;
    const now = new Date();
    await tx.jobExecution.updateMany({
      where: {
        jobName,
        status: "RUNNING",
        startedAt: { lt: new Date(now.getTime() - 30 * 60_000) },
      },
      data: {
        status: "FAILED",
        completedAt: now,
        failedCount: 1,
        errorSummary: "Execution exceeded its recovery window.",
      },
    });
    if (
      await tx.jobExecution.findFirst({
        where: { jobName, status: "RUNNING" },
        select: { id: true },
      })
    )
      return null;
    return tx.jobExecution.create({ data: { jobName } });
  });
  if (!execution) return { status: "SKIPPED" as const };
  const end = () => ({
    completedAt: new Date(),
    durationMs: Date.now() - execution.startedAt.getTime(),
  });
  try {
    const result = await definition.run();
    const status = result.failedCount ? "FAILED" : "SUCCEEDED";
    await db.jobExecution.updateMany({
      where: { id: execution.id, status: "RUNNING" },
      data: {
        ...end(),
        status,
        ...result,
        errorSummary: result.failedCount
          ? "Job reported recoverable errors or discrepancies."
          : null,
      },
    });
    if (jobName === "delivery") {
      const expired = await db.operationRateLimit.findMany({
        where: { expiresAt: { lt: new Date() } },
        select: { key: true },
        take: 500,
        orderBy: { expiresAt: "asc" },
      });
      await db.operationRateLimit.deleteMany({
        where: {
          key: { in: expired.map((row) => row.key) },
          expiresAt: { lt: new Date() },
        },
      });
    }
    return { status, id: execution.id, data: result.result };
  } catch {
    await db.jobExecution.updateMany({
      where: { id: execution.id, status: "RUNNING" },
      data: {
        ...end(),
        status: "FAILED",
        failedCount: 1,
        errorSummary: "Job processing failed.",
      },
    });
    operationalLog("error", "job_failed", {
      jobName,
      executionId: execution.id,
    });
    throw new AppError("INTERNAL_ERROR", "Job processing failed.");
  }
}
