import { z } from "zod";
import { AppError } from "@/lib/errors";
import { razorpayCredentials } from "./razorpay-client";

export async function createProviderRefund(
  input: {
    paymentId: string;
    amount: number;
    receipt: string;
    requestKey: string;
  },
  request = fetch,
) {
  const { key, secret } = razorpayCredentials();
  const response = await request(
    `https://api.razorpay.com/v1/payments/${encodeURIComponent(input.paymentId)}/refund`,
    {
      method: "POST",
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
      headers: {
        Authorization: `Basic ${Buffer.from(`${key}:${secret}`).toString("base64")}`,
        "Content-Type": "application/json",
        "X-Refund-Idempotency": input.requestKey,
      },
      body: JSON.stringify({
        amount: input.amount,
        receipt: input.receipt,
        speed: "normal",
      }),
    },
  );
  if (!response.ok)
    throw new AppError(
      "CONFLICT",
      "Razorpay has not confirmed the refund request. Reconcile or retry the same request.",
    );
  return z
    .object({ id: z.string().regex(/^rfnd_[A-Za-z0-9]+$/) })
    .parse(await response.json());
}
