"use client";
import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { supportAction } from "@/modules/support/actions";
export function SupportForm({
  action,
  id = "",
  root = "",
  submitAction = supportAction,
  label,
  children,
}: {
  action: string;
  id?: string;
  root?: string;
  submitAction?: (
    action: string,
    id: string,
    form: FormData,
  ) => Promise<{ ok: boolean; message: string; id?: string }>;
  label: string;
  children: ReactNode;
}) {
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <form
      className="grid min-w-0 max-w-xl grid-cols-1 gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget,
          data = new FormData(form);
        start(async () => {
          const result = await submitAction(action, id, data);
          setMessage(result.message);
          if (!result.ok) return;
          if (action === "create" && result.id)
            router.push(`${root}/${result.id}`);
          else {
            if (action === "reply" || action === "report") form.reset();
            router.refresh();
          }
        });
      }}
    >
      {children}
      <div>
        <button className="button button-primary" disabled={pending}>
          {pending ? "Saving…" : label}
        </button>
      </div>
      {message && <p aria-live="polite">{message}</p>}
    </form>
  );
}
