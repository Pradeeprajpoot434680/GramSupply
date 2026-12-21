import { z } from "zod";
import { privateRead } from "@/lib/private-api";
import { jsonBody, sameOrigin } from "@/lib/checkout-api";
import { AppError } from "@/lib/errors";
import { missing } from "@/lib/trade";
import { requestAccountLink } from "@/modules/auth/recovery";
import { email } from "@/modules/auth/validation";
import {
  authenticate,
  limitAuth,
  register,
  requestIdentity,
} from "@/modules/auth/service";
import {
  consumeLoginChallenge,
  createLoginChallenge,
} from "@/modules/auth/mfa";
import {
  createMobileSession,
  revokeMobileSession,
} from "@/modules/auth/mobile-session";

export function POST(
  request: Request,
  { params }: { params: Promise<{ action: string }> },
) {
  return privateRead(async () => {
    sameOrigin(request);
    const { action } = await params;
    if (action === "register") {
      await limitAuth("registration", requestIdentity(request.headers), 25);
      const input = await jsonBody(request);
      const user = await register(input);
      if (input && typeof input === "object" && "email" in input) {
        await requestAccountLink(
          email.parse(input.email),
          "VERIFY_EMAIL",
        ).catch(() => undefined);
      }
      return user;
    }
    if (action === "recover") {
      const address = email.parse(await jsonBody(request));
      await limitAuth("recovery-source", requestIdentity(request.headers), 30);
      try {
        await limitAuth("recovery-account", address, 4);
        await requestAccountLink(address, "RESET_PASSWORD");
      } catch {}
      return {
        message: "If the account is eligible, a link will arrive shortly.",
      };
    }
    if (action === "start") {
      const user = await authenticate(await jsonBody(request), request.headers);
      if (!user)
        throw new AppError("UNAUTHENTICATED", "Check your email and password.");
      return { challenge: await createLoginChallenge(user, true) };
    }
    if (action === "verify") {
      const { challenge, code } = z
        .object({
          challenge: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
          code: z.string().regex(/^\d{6}$/),
        })
        .strict()
        .parse(await jsonBody(request));
      const user = await consumeLoginChallenge(challenge, code, true);
      if (!user)
        throw new AppError(
          "UNAUTHENTICATED",
          "The sign-in code is incorrect or expired.",
        );
      return createMobileSession(user.id, user.passwordVersion);
    }
    if (action === "logout") {
      await revokeMobileSession(request.headers.get("authorization") ?? "");
      return { signedOut: true };
    }
    return missing("Endpoint");
  });
}
