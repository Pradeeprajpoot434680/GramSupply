import { canAccessAccount } from "@/modules/users/policy";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/forms/auth-form";
import { currentUser } from "@/lib/authorization";
import { roles } from "@/modules/auth/roles";

import { googleLoginEnabled } from "@/lib/auth";
import { pendingLogin } from "@/modules/auth/mfa";

export const metadata = { title: "Log in" };
export default async function Login({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [query, user] = await Promise.all([searchParams, currentUser()]);
  if (user && canAccessAccount(user.status, user.role))
    redirect(roles[user.role].path);
  return (
    <>
      <h1>Log in</h1>
      <p>Access your marketplace account.</p>
      {query.registered === "1" && (
        <p className="notice" role="status">
          Your account is ready. Log in to get started.
        </p>
      )}
      {query.account === "unavailable" && (
        <p className="notice error" role="alert">
          Your account is unavailable.
        </p>
      )}
      {typeof query.error === "string" && (
        <p className="notice error" role="alert">
          {query.error === "CodeDelivery"
            ? "Could not send the sign-in code. Please try again later."
            : "Google sign-in could not be completed. Use the verified email on your GramSupply account."}
        </p>
      )}
      <LoginForm
        googleEnabled={googleLoginEnabled}
        pendingOtp={await pendingLogin()}
      />
      <p>
        <Link href="/recover">Recover your account</Link>
      </p>
      <p>
        New here? <Link href="/register">Create an account</Link>
      </p>
    </>
  );
}
