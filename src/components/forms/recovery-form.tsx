"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  consumeAccountLinkAction,
  requestAccountLinkAction,
} from "@/modules/auth/actions";

export function RecoveryForm({
  mode,
}: {
  mode: "request" | "reset" | "verify";
}) {
  const token = useRef("");
  const [result, setResult] = useState<{ message?: string; error?: string }>();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (mode === "request") return;
    if (location.hash) {
      token.current = location.hash.slice(1);
      history.replaceState(history.state, "", location.pathname);
    }
  }, [mode]);
  return (
    <form
      className="form-stack"
      onSubmit={async (event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        setBusy(true);
        try {
          setResult(
            mode === "request"
              ? await requestAccountLinkAction(
                  data.get("email"),
                  data.get("purpose") === "verify"
                    ? "VERIFY_EMAIL"
                    : "RESET_PASSWORD",
                )
              : await consumeAccountLinkAction(
                  token.current,
                  mode === "reset" ? "RESET_PASSWORD" : "VERIFY_EMAIL",
                  data.get("password"),
                ),
          );
        } catch {
          setResult({ error: "The request could not be completed." });
        } finally {
          setBusy(false);
        }
      }}
    >
      {mode === "request" && (
        <>
          <label className="field">
            Email address
            <input required name="email" type="email" autoComplete="email" />
          </label>
          <label className="field">
            Request type
            <select name="purpose">
              <option value="reset">Reset password</option>
              <option value="verify">Verify email</option>
            </select>
          </label>
        </>
      )}
      {mode === "reset" && (
        <label className="field">
          New password
          <input
            name="password"
            type="password"
            required
            minLength={12}
            maxLength={128}
            autoComplete="new-password"
          />
        </label>
      )}
      <button
        className="button button-primary"
        disabled={busy || (mode !== "request" && Boolean(result?.message))}
      >
        {mode === "request"
          ? "Send link"
          : mode === "reset"
            ? "Change password"
            : "Verify email"}
      </button>
      {result?.error && <p role="alert">{result.error}</p>}
      {result?.message && <p role="status">{result.message}</p>}
      <Link href="/login">Back to sign in</Link>
    </form>
  );
}
