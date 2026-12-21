import { createHash } from "node:crypto";
import { db } from "./db";
import { AppError } from "./errors";

export async function rateLimit(
  operation: string,
  subject: string,
  max: number,
  seconds: number,
) {
  const key = createHash("sha256")
    .update(JSON.stringify([operation, subject]))
    .digest("hex");
  const [result] = await db.$queryRaw<{ hits: number; retryAfter: number }[]>`
    INSERT INTO "OperationRateLimit" AS r (key,hits,"expiresAt")
    VALUES (${key},1,NOW()+${seconds}*INTERVAL '1 second')
    ON CONFLICT (key) DO UPDATE SET
      hits = CASE WHEN r."expiresAt" <= NOW() THEN 1 ELSE LEAST(r.hits+1,${max + 1}) END,
      "expiresAt" = CASE WHEN r."expiresAt" <= NOW() THEN EXCLUDED."expiresAt" ELSE r."expiresAt" END
    RETURNING hits, GREATEST(1, CEIL(EXTRACT(EPOCH FROM ("expiresAt" - NOW()))))::int AS "retryAfter"`;
  if (result.hits > max)
    throw new AppError(
      "RATE_LIMITED",
      "Too many requests. Try again later.",
      result.retryAfter,
    );
}
