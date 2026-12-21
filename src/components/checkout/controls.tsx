"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Script from "next/script";
import {
  checkoutAction,
  confirmAction,
  orderAction,
  razorpayStartAction,
  razorpayVerifyAction,
  reorderAction,
  refundAction,
  reconcilePaymentAction,
  cancellationReviewAction,
} from "@/modules/checkout/actions";

type Outcome = { ok: true; data?: unknown } | { ok: false; error: string };

export function ConfirmCheckout({
  addressId,
  quoteHash,
  ready,
  cod,
  online,
}: {
  addressId: string;
  quoteHash: string;
  ready: boolean;
  cod: boolean;
  online: boolean;
}) {
  const router = useRouter();
  const attempt = useRef<{ payload: string; key: string } | null>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const method = new FormData(event.currentTarget).get("method");
        const payload = JSON.stringify([addressId, quoteHash, method]);
        if (attempt.current?.payload !== payload)
          attempt.current = { payload, key: crypto.randomUUID() };
        const idempotencyKey = attempt.current.key;
        start(async () => {
          const response = await confirmAction({
            addressId,
            quoteHash,
            method,
            idempotencyKey,
          });
          if (!response.ok) {
            setError(response.error);
            return;
          }
          router.push(`/shopkeeper/checkout/${response.data}`);
          router.refresh();
        });
      }}
    >
      <fieldset className="mb-4 space-y-3">
        <legend className="mb-2 font-semibold">Payment method</legend>
        {online && (
          <label className="block">
            <input name="method" type="radio" value="ONLINE" defaultChecked />{" "}
            Test online payment
          </label>
        )}
        {cod && (
          <label className="block">
            <input
              name="method"
              type="radio"
              value="CASH_ON_DELIVERY"
              defaultChecked={!online}
            />{" "}
            Cash on delivery
          </label>
        )}
      </fieldset>
      {!online && !cod && <p>No payment methods are available.</p>}
      <button
        className="button button-primary"
        disabled={!ready || pending || (!online && !cod)}
      >
        {pending ? "Checking availability…" : "Place order"}
      </button>
      {error && (
        <p className="market-warning mt-3" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

export function PaymentControls({
  id,
  provider,
  status,
  expired,
  simulator,
  razorpay,
}: {
  id: string;
  provider: string;
  status: string;
  expired: boolean;
  simulator: boolean;
  razorpay: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [scriptReady, setScriptReady] = useState(false);
  const [message, setMessage] = useState("");
  function act(action: "cancel" | "retry" | "simulate", value?: string) {
    start(async () => {
      const response = await checkoutAction(id, action, value);
      setMessage(
        response.ok
          ? value === "pending" || value === "delayed"
            ? "Payment is still pending. Return here to check again."
            : ""
          : response.error,
      );
      router.refresh();
    });
  }
  function launch() {
    start(async () => {
      const response = await razorpayStartAction(id);
      if (!response.ok) {
        setMessage(response.error);
        return;
      }
      const Razorpay = (
        window as unknown as {
          Razorpay?: new (options: object) => { open: () => void };
        }
      ).Razorpay;
      if (!Razorpay) {
        setMessage("The payment window could not load.");
        return;
      }
      const data = response.data;
      const widget = new Razorpay({
        key: data.key,
        amount: data.amount,
        currency: data.currency,
        order_id: data.orderId,
        name: "GramSupply",
        handler: (value: unknown) =>
          start(async () => {
            const verified = await razorpayVerifyAction(id, value);
            setMessage(
              verified.ok ? "Payment status refreshed." : verified.error,
            );
            router.refresh();
          }),
        modal: {
          ondismiss: () =>
            setMessage("Payment window closed. You can resume payment here."),
        },
      });
      widget.open();
    });
  }
  if (status !== "PENDING_PAYMENT" && status !== "PAYMENT_FAILED") return null;
  return (
    <section className="panel space-y-4">
      <h2 className="text-lg font-semibold">Payment</h2>
      <div className="flex flex-wrap gap-2">
        {!expired &&
          status === "PAYMENT_FAILED" &&
          (provider === "RAZORPAY" ? razorpay : simulator) && (
            <button
              className="button button-primary"
              disabled={pending}
              onClick={() => act("retry")}
            >
              Retry payment
            </button>
          )}
        {!expired &&
          status === "PENDING_PAYMENT" &&
          provider === "RAZORPAY" &&
          razorpay && (
            <>
              <Script
                src="https://checkout.razorpay.com/v1/checkout.js"
                onReady={() => setScriptReady(true)}
                onError={() => setMessage("Razorpay Checkout could not load.")}
              />
              <button
                className="button button-primary"
                disabled={pending || !scriptReady}
                onClick={launch}
              >
                Pay with Razorpay test mode
              </button>
            </>
          )}
        {!expired &&
          status === "PENDING_PAYMENT" &&
          provider === "LOCAL_SIMULATOR" &&
          simulator && (
            <>
              <button
                className="button button-primary"
                disabled={pending}
                onClick={() => act("simulate", "success")}
              >
                Simulate successful payment
              </button>
              <button
                className="button button-outline"
                disabled={pending}
                onClick={() => act("simulate", "failure")}
              >
                Simulate failed payment
              </button>
              <details className="w-full">
                <summary>More test scenarios</summary>
                <div className="mt-2 flex flex-wrap gap-2">
                  {["pending", "duplicate", "delayed", "expired"].map(
                    (outcome) => (
                      <button
                        key={outcome}
                        className="button button-outline"
                        disabled={pending}
                        onClick={() => act("simulate", outcome)}
                      >
                        {outcome}
                      </button>
                    ),
                  )}
                </div>
              </details>
            </>
          )}
        <button
          className="button button-outline"
          disabled={pending}
          onClick={() =>
            provider === "LOCAL_SIMULATOR" && simulator
              ? act("simulate", "refresh")
              : router.refresh()
          }
        >
          Refresh status
        </button>
        <button
          className="button button-outline"
          disabled={pending}
          onClick={() => act("cancel")}
        >
          Cancel checkout
        </button>
      </div>
      {message && <p aria-live="polite">{message}</p>}
    </section>
  );
}

export function OrderControls({
  id,
  status,
  next,
  reorderAllowed,
  cancel,
  reject,
  refundValue,
}: {
  id: string;
  status: string;
  next?: string;
  reorderAllowed: boolean;
  cancel: boolean;
  reject: boolean;
  refundValue?: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [message, setMessage] = useState("");
  const [skipped, setSkipped] = useState<{ name: string; reason: string }[]>(
    [],
  );
  const [pickupInstructions, setPickupInstructions] = useState("");
  function mutate(action: string, reason?: string) {
    start(async () => {
      const response = await orderAction(id, {
        action,
        expectedStatus: status,
        reason,
        pickupInstructions:
          next === "READY FOR PICKUP" ? pickupInstructions : undefined,
      });
      setMessage(response.ok ? "Order updated." : response.error);
      if (response.ok) router.refresh();
    });
  }
  return (
    <div className="space-y-3">
      {next === "READY FOR PICKUP" && (
        <label className="grid max-w-lg gap-1">
          Pickup instructions (optional)
          <textarea
            maxLength={500}
            value={pickupInstructions}
            onChange={(event) =>
              setPickupInstructions(event.currentTarget.value)
            }
            className="rounded border px-3 py-2"
          />
        </label>
      )}
      <div className="flex flex-wrap gap-2">
        {next && (
          <button
            className="button button-primary"
            disabled={pending}
            onClick={() => mutate("advance")}
          >
            {next}
          </button>
        )}
        {reorderAllowed && (
          <button
            className="button button-outline"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const response = await reorderAction(id);
                if (response.ok) {
                  setMessage(
                    `${response.data.added} product lines added to your cart.`,
                  );
                  setSkipped(response.data.skipped);
                  router.refresh();
                } else setMessage(response.error);
              })
            }
          >
            Reorder
          </button>
        )}
      </div>
      {(cancel || reject) && (
        <details>
          <summary>{reject ? "Reject order" : "Cancel order"}</summary>
          <form
            className="mt-3 space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              mutate(
                reject ? "reject" : "cancel",
                String(new FormData(event.currentTarget).get("reason")),
              );
            }}
          >
            {refundValue && (
              <p>
                Expected refund {refundValue}. Processing time depends on the
                payment provider.
              </p>
            )}
            <label className="block">
              Reason{" "}
              <input
                required
                name="reason"
                maxLength={500}
                className="rounded border px-3 py-2"
              />
            </label>
            <button className="button button-outline" disabled={pending}>
              {reject ? "Confirm rejection" : "Confirm cancellation"}
            </button>
          </form>
        </details>
      )}
      {message && <p aria-live="polite">{message}</p>}
      {skipped.length > 0 && (
        <ul className="list-disc pl-5">
          {skipped.map((item) => (
            <li key={item.name}>
              {item.name} · {item.reason}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function RefundControl({ id }: { id: string }) {
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <div className="space-y-2">
      <button
        className="button button-outline"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const response: Outcome = await refundAction(id);
            setMessage(
              response.ok ? "Refund status refreshed." : response.error,
            );
            router.refresh();
          })
        }
      >
        Process or reconcile refund
      </button>
      {message && <p aria-live="polite">{message}</p>}
    </div>
  );
}

export function ReconcilePaymentControl({ id }: { id: string }) {
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <div className="space-y-2">
      <button
        className="button button-outline"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const response = await reconcilePaymentAction(id);
            setMessage(
              response.ok
                ? `Checked ${response.data.observed} provider payment records.`
                : response.error,
            );
            router.refresh();
          })
        }
      >
        Reconcile with Razorpay
      </button>
      {message && <p aria-live="polite">{message}</p>}
    </div>
  );
}

export function CancellationReviewControl({
  id,
  action,
}: {
  id: string;
  action: "request" | "decline";
}) {
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const label =
    action === "request"
      ? "Request cancellation review"
      : "Decline cancellation request";
  return (
    <details>
      <summary>{label}</summary>
      <form
        className="mt-3 space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          const reason = new FormData(event.currentTarget).get("reason");
          start(async () => {
            const response = await cancellationReviewAction(id, {
              action,
              reason,
            });
            setMessage(
              response.ok ? "Cancellation review updated." : response.error,
            );
            if (response.ok) router.refresh();
          });
        }}
      >
        <label className="grid max-w-lg gap-1">
          Reason
          <textarea
            name="reason"
            required
            maxLength={500}
            className="rounded border px-3 py-2"
          />
        </label>
        <button className="button button-outline" disabled={pending}>
          {label}
        </button>
      </form>
      {message && <p aria-live="polite">{message}</p>}
    </details>
  );
}
