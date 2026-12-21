import { z } from "zod";
import { AppError } from "@/lib/errors";
import { conflict } from "@/lib/trade";

export function razorpayCredentials() {
  const key = process.env.RAZORPAY_KEY_ID;
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!key?.startsWith("rzp_test_") || !secret)
    conflict("Razorpay test credentials are required.");
  return { key, secret };
}

const order = z.object({
  id: z.string(),
  receipt: z.string().nullish(),
  amount: z.coerce.number().int().positive(),
  currency: z.string(),
});
const payment = z.object({ status: z.string() }).passthrough();
const refund = z.object({
  id: z.string(),
  payment_id: z.string(),
  receipt: z.string().nullish(),
  amount: z.coerce.number().int().positive(),
  currency: z.string(),
  status: z.string(),
});
const collection = <T extends z.ZodType>(schema: T) =>
  z.object({ items: z.array(schema) });
const pathId = encodeURIComponent;

export function razorpay(timeoutMs = 8_000, request = fetch) {
  const { key, secret } = razorpayCredentials();
  async function call<T>(path: string, schema: z.ZodType<T>, body?: object) {
    try {
      const response = await request(`https://api.razorpay.com/v1/${path}`, {
        method: body ? "POST" : "GET",
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
          Authorization: `Basic ${Buffer.from(`${key}:${secret}`).toString("base64")}`,
          ...(body && { "Content-Type": "application/json" }),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      if (response.ok) {
        const parsed = schema.safeParse(await response.json());
        if (parsed.success) return parsed.data;
      }
    } catch {
      // A timeout or transport failure may leave a provider write in doubt.
    }
    throw new AppError(
      "CONFLICT",
      "Razorpay did not confirm the request. Check its status before retrying.",
    );
  }

  return {
    orders: {
      all: ({ count, receipt }: { count: number; receipt?: string }) => {
        const query = new URLSearchParams({ count: String(count) });
        if (receipt) query.set("receipt", receipt);
        return call(`orders?${query}`, collection(order));
      },
      create: (body: {
        amount: number;
        currency: string;
        receipt: string;
        partial_payment: false;
      }) => call("orders", order, body),
      fetchPayments: (id: string) =>
        call(`orders/${pathId(id)}/payments`, collection(payment)),
    },
    payments: {
      fetch: (id: string) => call(`payments/${pathId(id)}`, payment),
      fetchRefund: (id: string, refundId: string) =>
        call(`payments/${pathId(id)}/refunds/${pathId(refundId)}`, refund),
      fetchMultipleRefund: (id: string, { count }: { count: number }) =>
        call(
          `payments/${pathId(id)}/refunds?count=${count}`,
          collection(refund),
        ),
    },
  };
}
