import { canAccessAccount } from "@/modules/users/policy";
import { isIP } from "node:net";
import { operationalLog } from "@/modules/operations/log";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { createHmac } from "node:crypto";
import { authSecret } from "@/lib/env";
import { dummyHash, hashPassword, verifyPassword } from "./password";
import { createAccount } from "./repository";
import { loginSchema, registrationSchema } from "./validation";

export async function limitAuth(scope: string, identity: string, max: number) {
  const key = createHmac("sha256", authSecret())
    .update(`${scope}:${identity}`)
    .digest("hex");
  const [row] = await db.$queryRaw<{ attempts: number; retryAfter: number }[]>`
    INSERT INTO "AuthAttempt" ("key", "attempts", "expiresAt")
    VALUES (${key}, 1, now() + interval '15 minutes')
    ON CONFLICT ("key") DO UPDATE SET
      "attempts" = CASE WHEN "AuthAttempt"."expiresAt" <= now() THEN 1 ELSE LEAST("AuthAttempt"."attempts" + 1, 1000000) END,
      "expiresAt" = CASE WHEN "AuthAttempt"."expiresAt" <= now() THEN EXCLUDED."expiresAt" ELSE "AuthAttempt"."expiresAt" END
    RETURNING "attempts", GREATEST(1, CEIL(EXTRACT(EPOCH FROM ("expiresAt" - NOW()))))::int AS "retryAfter"`;
  if (row.attempts > max) {
    operationalLog("warn", "auth_rate_limited");
    throw new AppError(
      "RATE_LIMITED",
      "Too many attempts. Try again later.",
      row.retryAfter,
    );
  }
}

export function requestIdentity(headers: Pick<Headers, "get">) {
  if (process.env.VERCEL === "1") {
    const ip = headers.get("x-vercel-forwarded-for")?.trim();
    return ip && isIP(ip) ? ip : "unknown";
  }
  return "local";
}

export async function register(input: unknown) {
  const { name, email, phone, password, role } =
    registrationSchema.parse(input);
  return createAccount({
    name,
    email,
    phone,
    passwordHash: await hashPassword(password),
    role,
  });
}

export async function authenticate(
  input: unknown,
  headers: Pick<Headers, "get">,
) {
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) return null;
  const { email, password } = parsed.data;
  await limitAuth("login-source", requestIdentity(headers), 80);
  await limitAuth("login-account", email, 10);
  const user = await db.user.findUnique({
    where: { email },
    select: {
      id: true,
      name: true,
      email: true,
      passwordHash: true,
      passwordVersion: true,
      role: true,
      status: true,
    },
  });
  const valid = await verifyPassword(password, user?.passwordHash ?? dummyHash);
  if (!valid || !user || !canAccessAccount(user.status, user.role)) return null;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    passwordVersion: user.passwordVersion,
  };
}
