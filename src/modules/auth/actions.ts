"use server";

import { consumeAccountLink, requestAccountLink } from "./recovery";
import { email } from "./validation";
import { headers } from "next/headers";
import { safeError } from "@/lib/errors";
import { authenticate, limitAuth, register, requestIdentity } from "./service";
import { beginLoginChallenge } from "./mfa";
import { redirect } from "next/navigation";

export async function registerAction(input: unknown) {
  try {
    await limitAuth("registration", requestIdentity(await headers()), 25);
    await register(input);
    if (input && typeof input === "object" && "email" in input) {
      await requestAccountLink(email.parse(input.email), "VERIFY_EMAIL").catch(
        () => undefined,
      );
    }
  } catch (error) {
    return safeError(error);
  }
  redirect("/login?registered=1");
}

export async function beginPasswordLogin(input: unknown) {
  try {
    const user = await authenticate(input, await headers());
    if (!user)
      return { message: "Sign-in failed. Check your email and password." };
    await beginLoginChallenge(user);
    return { message: "" };
  } catch (error) {
    return safeError(error);
  }
}

export async function requestAccountLinkAction(
  input: unknown,
  purpose: "RESET_PASSWORD" | "VERIFY_EMAIL",
) {
  try {
    await limitAuth("recovery-source", requestIdentity(await headers()), 30);
    const address = email.parse(input);
    await limitAuth("recovery-account", address, 4);
    if (purpose === "RESET_PASSWORD" || purpose === "VERIFY_EMAIL")
      await requestAccountLink(address, purpose);
  } catch {}
  return { message: "If the account is eligible, a link will arrive shortly." };
}

export async function consumeAccountLinkAction(
  token: unknown,
  purpose: "RESET_PASSWORD" | "VERIFY_EMAIL",
  password?: unknown,
) {
  try {
    await limitAuth("recovery-verify", requestIdentity(await headers()), 35);
    if (purpose !== "RESET_PASSWORD" && purpose !== "VERIFY_EMAIL")
      return { error: "Invalid request." };
    await consumeAccountLink(token, purpose, password);
    return {
      message:
        purpose === "RESET_PASSWORD"
          ? "Password changed. You can sign in now."
          : "Email verified. You can sign in now.",
    };
  } catch (error) {
    return { error: safeError(error).message };
  }
}
