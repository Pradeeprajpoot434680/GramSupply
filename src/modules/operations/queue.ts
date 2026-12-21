import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";

const queues = {
  mail: {
    table: Prisma.sql`"EmailOutbox"`,
    key: Prisma.sql`id`,
    keyType: Prisma.sql`uuid`,
    active: Prisma.sql`"sentAt" IS NULL AND "discardedAt" IS NULL`,
    scrub: Prisma.sql`, body = '', "accountTokenId" = NULL`,
    limit: Prisma.sql`8`,
  },
  storage: {
    table: Prisma.sql`"StorageDeletion"`,
    key: Prisma.sql`path`,
    keyType: Prisma.sql`text`,
    active: Prisma.sql`TRUE`,
    scrub: Prisma.empty,
    limit: Prisma.sql`"attemptLimit"`,
  },
};

const leaseSeconds = 300;
const batchSize = 4;
export type Queue = keyof typeof queues;
export type Claim = { key: string; attempts: number; attemptLimit: number };
type FailureCode =
  | "DELIVERY_UNCONFIRMED"
  | "PROVIDER_REJECTED"
  | "STORAGE_UNAVAILABLE"
  | "LEASE_EXHAUSTED";

export function retryDelaySeconds(attempt: number, retryAfterSeconds = 0) {
  const backoff = Math.min(7200, 60 * 2 ** attempt);
  return Math.max(
    Math.min(7200, backoff + Math.floor(Math.random() * 30)),
    Math.min(86_400, retryAfterSeconds),
  );
}

function owned(queue: Queue, claim: Claim) {
  const { key, keyType, active } = queues[queue];
  return Prisma.sql`
    ${key} = ${claim.key}::${keyType} AND attempts = ${claim.attempts}
    AND "leaseUntil" > NOW() AND "deadAt" IS NULL AND ${active}`;
}

export async function claimJobs(queue: Queue, onlyKey?: string) {
  const { table, key, keyType, active, scrub, limit } = queues[queue];
  const scope =
    onlyKey === undefined
      ? Prisma.empty
      : Prisma.sql`AND ${key} = ${onlyKey}::${keyType}`;
  await db.$executeRaw`
    WITH exhausted AS (
      SELECT ${key} FROM ${table}
      WHERE ${active} ${scope} AND "deadAt" IS NULL AND attempts >= ${limit}
        AND "availableAt" <= NOW() AND "leaseUntil" <= NOW()
      ORDER BY "leaseUntil", ${key} LIMIT ${batchSize} FOR UPDATE SKIP LOCKED
    )
    UPDATE ${table} AS job SET "deadAt" = NOW(), "leaseUntil" = NULL,
      "failureCode" = 'LEASE_EXHAUSTED' ${scrub}
    FROM exhausted WHERE job.${key} = exhausted.${key}`;
  return db.$queryRaw<Claim[]>`
    WITH due AS (
      SELECT ${key} FROM ${table}
      WHERE ${active} ${scope} AND "deadAt" IS NULL AND attempts < ${limit}
        AND "availableAt" <= NOW() AND ("leaseUntil" IS NULL OR "leaseUntil" <= NOW())
      ORDER BY "availableAt", ${key} LIMIT ${batchSize} FOR UPDATE SKIP LOCKED
    )
    UPDATE ${table} AS job SET attempts = job.attempts + 1,
      "leaseUntil" = NOW() + ${leaseSeconds} * INTERVAL '1 second'
    FROM due WHERE job.${key} = due.${key}
    RETURNING job.${key}::text AS key, job.attempts, ${limit} AS "attemptLimit"`;
}

export function finishMail(claim: Claim, outcome: "sentAt" | "discardedAt") {
  const timestamp =
    outcome === "sentAt" ? Prisma.sql`"sentAt"` : Prisma.sql`"discardedAt"`;
  return db.$executeRaw`
    UPDATE "EmailOutbox" SET ${timestamp} = NOW(), "leaseUntil" = NULL,
      "failureCode" = NULL, body = '', "accountTokenId" = NULL
    WHERE ${owned("mail", claim)}`;
}

export function finishStorage(claim: Claim) {
  return db.$executeRaw`DELETE FROM "StorageDeletion" WHERE ${owned("storage", claim)}`;
}

export function failJob(
  queue: Queue,
  claim: Claim,
  code: FailureCode,
  permanent = false,
  retryAfter = 0,
) {
  const { table, scrub } = queues[queue];
  if (permanent || claim.attempts >= claim.attemptLimit)
    return db.$executeRaw`
      UPDATE ${table} SET "deadAt" = NOW(), "leaseUntil" = NULL, "failureCode" = ${code} ${scrub}
      WHERE ${owned(queue, claim)}`;
  return db.$executeRaw`
    UPDATE ${table} SET "availableAt" = NOW() + ${retryDelaySeconds(claim.attempts, retryAfter)} * INTERVAL '1 second',
      "leaseUntil" = NULL, "failureCode" = ${code}
    WHERE ${owned(queue, claim)}`;
}

export function mailClaimIsCurrent(claim: Claim) {
  return db.$queryRaw<{ current: boolean }[]>`
    SELECT EXISTS(SELECT 1 FROM "EmailOutbox" WHERE ${owned("mail", claim)}) AS current`;
}
