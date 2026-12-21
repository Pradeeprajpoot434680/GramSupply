import { randomBytes } from "node:crypto";
import { z } from "zod";
import { db } from "@/lib/db";
import { accountTokenIdentity } from "./token-identity";
import { conflict } from "@/lib/trade";
import { providerConfiguration } from "@/config/environment";
import { queueEmail } from "@/modules/email/outbox";
import { sealEmail } from "@/modules/email/sealed";
import { password } from "./validation";
import { hashPassword } from "./password";
import { canAccessAccount } from "@/modules/users/policy";

export type Purpose = "RESET_PASSWORD" | "VERIFY_EMAIL";
const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

export async function requestAccountLink(email: string, purpose: Purpose) {
  const origin = providerConfiguration().NEXTAUTH_URL;
  if (!origin) return;
  const user = await db.user.findUnique({
    where: { email },
    select: { id: true, emailVerifiedAt: true, status: true, role: true },
  });
  if (
    !user ||
    !canAccessAccount(user.status, user.role) ||
    (purpose === "VERIFY_EMAIL" && user.emailVerifiedAt) ||
    (purpose === "RESET_PASSWORD" && !user.emailVerifiedAt)
  )
    return;
  const raw = randomBytes(32).toString("base64url");
  const id = accountTokenIdentity(raw);
  const reset = purpose === "RESET_PASSWORD";
  const expiresAt = new Date(Date.now() + (reset ? 30 : 60) * 60_000);
  const link = new URL(reset ? "/reset-password" : "/verify-email", origin);
  link.hash = raw;
  const subject = reset
    ? "Reset your GramSupply password"
    : "Verify your GramSupply email";
  await db.$transaction(async (tx) => {
    await tx.accountToken.upsert({
      where: { userId_purpose: { userId: user.id, purpose } },
      create: { id, userId: user.id, purpose, expiresAt },
      update: { id, expiresAt },
    });
    await queueEmail(
      tx,
      user.id,
      subject,
      sealEmail(
        `${subject}\n${link}\nThis link is valid for ${reset ? 30 : 60} minutes. If you did not request it, ignore this message.`,
      ),
      { accountTokenId: id },
    );
  });
}

export async function consumeAccountLink(
  raw: unknown,
  purpose: Purpose,
  input?: unknown,
) {
  const id = accountTokenIdentity(tokenSchema.parse(raw));
  const where = { id, purpose, expiresAt: { gt: new Date() } };
  if (!(await db.accountToken.findFirst({ where, select: { id: true } })))
    conflict("This link has expired or already been used.");
  const passwordHash =
    purpose === "RESET_PASSWORD"
      ? await hashPassword(password.parse(input))
      : undefined;
  await db.$transaction(async (tx) => {
    const [token] = await tx.$queryRaw<{ userId: string }[]>`
      DELETE FROM "AccountToken" WHERE id=${id} AND purpose=${purpose} AND "expiresAt">NOW()
      RETURNING "userId"`;
    if (!token) return conflict("This link has expired or already been used.");
    const user = await tx.user.findUniqueOrThrow({
      where: { id: token.userId },
    });
    if (!canAccessAccount(user.status, user.role))
      conflict("This account is unavailable.");
    if (!passwordHash) {
      await tx.user.updateMany({
        where: { id: user.id, emailVerifiedAt: null },
        data: { emailVerifiedAt: new Date() },
      });
      return;
    }
    await tx.user.update({
      where: { id: user.id },
      data: { passwordHash, passwordVersion: { increment: 1 } },
    });
    await tx.webSession.deleteMany({ where: { userId: user.id } });
    await tx.mobileSession.deleteMany({ where: { userId: user.id } });
    await queueEmail(
      tx,
      user.id,
      "Your GramSupply password changed",
      "Your password was changed. Contact support if you did not request this change.",
    );
  });
}
