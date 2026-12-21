import "server-only";

import {
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from "node:crypto";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { authSecret } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { canAccessAccount } from "@/modules/users/policy";
import { sendLoginCode } from "./mail";

const challengeCookie = "gramsupply-login-challenge";
const lifetime = 5 * 60;
const maxAttempts = 5;

function challengeId(token: string, mobile = false) {
  return createHash("sha256")
    .update(mobile ? `mobile:${token}` : token)
    .digest("hex");
}

function codeHash(id: string, code: string) {
  return createHmac("sha256", authSecret())
    .update(`login-otp:${id}:${code}`)
    .digest("hex");
}

export async function pendingLogin() {
  return (await cookies()).has(challengeCookie);
}

export async function createLoginChallenge(
  user: { id: string; email: string; passwordVersion: number },
  mobile: boolean,
  prior?: string,
) {
  await rateLimit("login-otp-send", user.id, 5, 15 * 60);
  const now = new Date();
  const token = randomBytes(32).toString("base64url");
  const id = challengeId(token, mobile);
  const otp = randomInt(1_000_000).toString().padStart(6, "0");
  await db.$transaction([
    db.loginChallenge.deleteMany({
      where: {
        OR: [
          { expiresAt: { lte: now } },
          ...(prior ? [{ id: challengeId(prior, mobile) }] : []),
        ],
      },
    }),
    db.loginChallenge.create({
      data: {
        id,
        userId: user.id,
        passwordVersion: user.passwordVersion,
        email: user.email,
        codeHash: codeHash(id, otp),
        expiresAt: new Date(now.getTime() + lifetime * 1000),
      },
    }),
  ]);
  try {
    await sendLoginCode(user.email, otp);
  } catch {
    await db.loginChallenge.deleteMany({ where: { id } });
    throw new AppError(
      "INTERNAL_ERROR",
      "Could not send the sign-in code. Please try again later.",
    );
  }
  return token;
}

export async function beginLoginChallenge(user: {
  id: string;
  email: string;
  passwordVersion: number;
}) {
  const jar = await cookies();
  const token = await createLoginChallenge(
    user,
    false,
    jar.get(challengeCookie)?.value,
  );
  jar.set(challengeCookie, token, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure:
      process.env.NODE_ENV === "production" &&
      !process.env.NEXTAUTH_URL?.startsWith("http://"),
    maxAge: lifetime,
  });
}

export async function verifyLoginCode(code: unknown) {
  const jar = await cookies();
  const user = await consumeLoginChallenge(
    jar.get(challengeCookie)?.value,
    code,
    false,
  );
  if (user) jar.delete(challengeCookie);
  return user;
}

export async function consumeLoginChallenge(
  token: unknown,
  code: unknown,
  mobile: boolean,
) {
  if (
    typeof token !== "string" ||
    !/^[A-Za-z0-9_-]{43}$/.test(token) ||
    typeof code !== "string" ||
    !/^\d{6}$/.test(code)
  )
    return null;
  const id = challengeId(token, mobile);
  return db.$transaction(async (tx) => {
    const [challenge] = await tx.$queryRaw<
      {
        userId: string;
        passwordVersion: number;
        email: string;
        codeHash: string;
        attempts: number;
        expiresAt: Date;
      }[]
    >`SELECT "userId", "passwordVersion", email, "codeHash", attempts, "expiresAt"
          FROM "LoginChallenge" WHERE id = ${id} FOR UPDATE`;
    if (
      !challenge ||
      challenge.expiresAt.getTime() <= Date.now() ||
      challenge.attempts >= maxAttempts
    )
      return null;

    const matches = timingSafeEqual(
      Buffer.from(challenge.codeHash, "hex"),
      Buffer.from(codeHash(id, code), "hex"),
    );
    if (!matches) {
      await tx.loginChallenge.update({
        where: { id },
        data: { attempts: { increment: 1 } },
      });
      return null;
    }

    await tx.loginChallenge.delete({ where: { id } });
    const account = await tx.user.findUnique({
      where: { id: challenge.userId },
    });
    if (
      !account ||
      account.email !== challenge.email ||
      account.passwordVersion !== challenge.passwordVersion ||
      !canAccessAccount(account.status, account.role)
    )
      return null;
    await tx.user.updateMany({
      where: { id: account.id, email: account.email, emailVerifiedAt: null },
      data: { emailVerifiedAt: new Date() },
    });
    return {
      id: account.id,
      email: account.email,
      name: account.name,
      passwordVersion: account.passwordVersion,
    };
  });
}
