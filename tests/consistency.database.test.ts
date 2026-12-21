import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("Transaction and ledger consistency", () => {
  let db: PrismaClient;

  beforeAll(async () => {
    const target = new URL(url!);
    if (
      target.pathname !== "/gramsupply_test" ||
      !["127.0.0.1", "localhost", "[::1]"].includes(target.hostname) ||
      url === process.env.DATABASE_URL ||
      url === process.env.DIRECT_URL
    )
      throw new Error("Use the isolated loopback gramsupply_test database.");
    vi.stubEnv("DATABASE_URL", url);
    ({ db } = await import("@/lib/db"));
  });

  afterAll(async () => {
    await db?.$disconnect();
    vi.unstubAllEnvs();
  });

  it("deduplicates concurrent postings, rejects different replays and seals committed lines", async () => {
    const { postLedger } = await import("@/modules/finance/ledger");
    const reference = randomUUID();
    const post = (amount: string) =>
      db.$transaction((tx) =>
        postLedger(tx, "Fixture", reference, "TEST_POSTING", [
          ["FIXTURE_DEBIT", amount, 0],
          ["FIXTURE_CREDIT", 0, amount],
        ]),
      );
    await Promise.all([post("10"), post("10.00")]);
    await expect(post("11")).rejects.toThrow("already posted");
    const posted = await db.ledgerTransaction.findUniqueOrThrow({
      where: { idempotencyKey: `TEST_POSTING:${reference}:` },
      include: { ledgerEntryByTransaction: true },
    });
    const [line] = posted.ledgerEntryByTransaction;
    await expect(
      db.ledgerEntry.createMany({
        data: [
          {
            transactionId: posted.id,
            accountId: line.accountId,
            debitAmount: 1,
          },
          {
            transactionId: posted.id,
            accountId: line.accountId,
            creditAmount: 1,
          },
        ],
      }),
    ).rejects.toThrow("inserted with their journal");
    expect(
      await db.ledgerEntry.count({ where: { transactionId: posted.id } }),
    ).toBe(2);
  });

  it("retries a PostgreSQL serialization abort from the start and rolls back its writes", async () => {
    const { retryTransaction } = await import("@/lib/transaction");
    const key = randomUUID();
    let attempts = 0;
    await retryTransaction(async (tx) => {
      await tx.operationRateLimit.create({
        data: { key, hits: 1, expiresAt: new Date(Date.now() + 60_000) },
      });
      if (++attempts === 1)
        await tx.$executeRaw`DO $$ BEGIN RAISE EXCEPTION 'fixture concurrency abort' USING ERRCODE = '40001'; END $$`;
    });
    expect(attempts).toBe(2);
    expect(await db.operationRateLimit.count({ where: { key } })).toBe(1);
  });

  it("does not retry application conflicts", async () => {
    const { retryTransaction } = await import("@/lib/transaction");
    const { AppError } = await import("@/lib/errors");
    const work = vi.fn(async () => {
      throw new AppError("CONFLICT", "Fixture state conflict.");
    });
    await expect(retryTransaction(work)).rejects.toThrow(
      "Fixture state conflict",
    );
    expect(work).toHaveBeenCalledTimes(1);
  });
});
