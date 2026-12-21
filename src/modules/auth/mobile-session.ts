import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { AppError } from "@/lib/errors";
import { db } from "@/lib/db";

function bearerHash(authorization: string) {
  const match = /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(authorization);
  return match ? hash(match[1]) : null;
}

function hash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function createMobileSession(
  userId: string,
  passwordVersion: number,
) {
  const token = randomBytes(32).toString("base64url");
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 8 * 60 * 60 * 1000);
  await db.$transaction(async (tx) => {
    const [owner] = await tx.$queryRaw<{ passwordVersion: number }[]>`
      SELECT "passwordVersion" FROM "User" WHERE id=${userId}::uuid FOR SHARE`;
    if (!owner || owner.passwordVersion !== passwordVersion)
      throw new AppError("UNAUTHENTICATED", "Sign in again.");
    await tx.mobileSession.create({
      data: { tokenHash: hash(token), userId, expiresAt },
    });
  });
  return { token, expiresAt };
}

export async function mobileSessionUserId(authorization: string) {
  const tokenHash = bearerHash(authorization);
  if (!tokenHash) return null;
  const session = await db.mobileSession.findUnique({
    where: { tokenHash, expiresAt: { gt: new Date() } },
    select: { userId: true },
  });
  return session?.userId ?? null;
}

export async function revokeMobileSession(authorization: string) {
  const tokenHash = bearerHash(authorization);
  if (tokenHash) await db.mobileSession.deleteMany({ where: { tokenHash } });
}
