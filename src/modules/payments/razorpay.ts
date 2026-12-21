import { razorpayCheckoutEnabled } from "@/config/environment";
import { assertCommerceWritable } from "@/modules/operations/maintenance";
import { rateLimit } from "@/lib/rate-limit";
import { createHmac, timingSafeEqual } from "node:crypto";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { conflict, idSchema, invalid, missing } from "@/lib/trade";
import { lockCheckout } from "@/modules/checkout/service";
import { assertRole } from "@/modules/users/policy";
import { withActor, type Actor } from "@/modules/users/repository";
import {
  applyPaymentResult,
  recordProviderEvent,
  type PaymentResult,
} from "./service";

import { razorpay, razorpayCredentials } from "./razorpay-client";

export function paise(amount: Prisma.Decimal) {
  const units = amount.mul(100);
  if (!units.isInteger() || units.lte(0) || units.gt(Number.MAX_SAFE_INTEGER))
    conflict("The amount cannot be sent to Razorpay.");
  return units.toNumber();
}

export function verifyRazorpaySignature(
  payload: string | Buffer,
  signature: string | null,
  secret: string,
) {
  if (!signature || !/^[0-9a-f]{64}$/i.test(signature)) return false;
  return timingSafeEqual(
    createHmac("sha256", secret).update(payload).digest(),
    Buffer.from(signature, "hex"),
  );
}
const paymentSchema = z.object({
  id: z.string(),
  order_id: z.string(),
  amount: z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  currency: z.string(),
  status: z.enum(["captured", "failed", "authorized"]),
  fee: z.coerce.number().int().nonnegative().nullish(),
});
function resultFrom(raw: unknown): PaymentResult {
  const row = paymentSchema.parse(raw);
  return {
    orderId: row.order_id,
    paymentId: row.id,
    amount: new Prisma.Decimal(row.amount).div(100),
    currency: row.currency,
    status:
      row.status === "captured"
        ? "CAPTURED"
        : row.status === "failed"
          ? "FAILED"
          : "AUTHORIZED",
    fee: row.fee == null ? undefined : new Prisma.Decimal(row.fee).div(100),
  };
}

export async function initializeRazorpay(actor: Actor, id: unknown) {
  assertRole(actor.role, ["SHOPKEEPER"]);
  const checkoutId = idSchema.parse(id);
  await rateLimit("payments.initialize", actor.id, 20, 600);
  if (!razorpayCheckoutEnabled()) conflict("Razorpay checkout is unavailable.");
  const { key } = razorpayCredentials();
  const attempt = await withActor(actor, async (tx) => {
    await assertCommerceWritable(tx);
    const checkout = await lockCheckout(tx, checkoutId);
    if (checkout.userId !== actor.id) missing("Checkout");
    const payment = checkout.paymentByCheckout[0];
    if (
      payment?.provider !== "RAZORPAY" ||
      checkout.status !== "PENDING_PAYMENT" ||
      checkout.expiresAt <= new Date()
    )
      conflict("Razorpay is unavailable for this checkout.");
    const recent = await tx.paymentAttempt.findFirst({
      where: {
        paymentId: payment.id,
        providerOrderId: { not: null },
        status: { in: ["PENDING", "AUTHORIZED"] },
      },
      orderBy: { createdAt: "desc" },
    });
    if (recent) return { ...recent, recover: false };
    const initializing = await tx.paymentAttempt.findFirst({
      where: {
        paymentId: payment.id,
        status: "CREATED",
        updatedAt: { gt: new Date(Date.now() - 60_000) },
      },
    });
    if (initializing)
      conflict("Payment setup is in progress. Try again shortly.");
    const orphan = await tx.paymentAttempt.findFirst({
      where: {
        paymentId: payment.id,
        providerOrderId: null,
        OR: [
          { status: "CREATED" },
          { status: "FAILED", failureCode: "INITIALIZATION_FAILED" },
        ],
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
    if (orphan) {
      const claimed = await tx.paymentAttempt.update({
        where: { id: orphan.id },
        data: { status: "CREATED", failureCode: null, failureMessage: null },
      });
      return { ...claimed, recover: true };
    }
    const created = await tx.paymentAttempt.create({
      data: {
        paymentId: payment.id,
        provider: "RAZORPAY",
        amount: payment.amount,
        currency: payment.currency,
      },
    });
    return { ...created, recover: false };
  });
  if (attempt.providerOrderId)
    return {
      key,
      orderId: attempt.providerOrderId,
      amount: paise(attempt.amount),
      currency: attempt.currency,
    };
  try {
    const client = razorpay();
    const amount = paise(attempt.amount);
    const matches = attempt.recover
      ? (
          await client.orders.all({ receipt: attempt.id, count: 10 })
        ).items.filter((order) => order.receipt === attempt.id)
      : [];
    if (attempt.recover && matches.length !== 1)
      conflict(
        "Razorpay order setup is unresolved. Reconcile this receipt before creating another order.",
      );
    const order =
      matches[0] ??
      (await client.orders.create({
        amount,
        currency: attempt.currency,
        receipt: attempt.id,
        partial_payment: false,
      }));
    if (
      order.amount !== amount ||
      order.currency !== attempt.currency ||
      order.receipt !== attempt.id
    )
      conflict("Provider order does not match the payment attempt.");
    await db.paymentAttempt.update({
      where: { id: attempt.id },
      data: { providerOrderId: order.id, status: "PENDING" },
    });
    return {
      key,
      orderId: order.id,
      amount: paise(attempt.amount),
      currency: attempt.currency,
    };
  } catch (error) {
    await db.paymentAttempt.updateMany({
      where: { id: attempt.id, status: "CREATED" },
      data: {
        status: "FAILED",
        failureCode: "INITIALIZATION_FAILED",
        failureMessage: "Razorpay could not initialize payment.",
      },
    });
    throw error;
  }
}

export async function verifyRazorpay(
  actor: Actor,
  id: unknown,
  input: unknown,
) {
  assertRole(actor.role, ["SHOPKEEPER"]);
  const checkoutId = idSchema.parse(id);
  const data = z
    .object({
      razorpay_order_id: z.string().max(90),
      razorpay_payment_id: z.string().max(90),
      razorpay_signature: z.string().max(128),
    })
    .strict()
    .parse(input);
  const attempt =
    (await db.paymentAttempt.findFirst({
      where: {
        provider: "RAZORPAY",
        providerOrderId: data.razorpay_order_id,
        payment: { checkoutId, userId: actor.id },
      },
    })) ?? missing("Payment attempt");
  if (
    !verifyRazorpaySignature(
      `${attempt.providerOrderId}|${data.razorpay_payment_id}`,
      data.razorpay_signature,
      razorpayCredentials().secret,
    )
  )
    invalid("Payment signature is invalid.");
  const result = resultFrom(
    await razorpay().payments.fetch(data.razorpay_payment_id),
  );
  if (
    result.orderId !== attempt.providerOrderId ||
    result.paymentId !== data.razorpay_payment_id
  )
    conflict("Payment does not match this checkout.");
  await withActor(actor, (tx) => applyPaymentResult(tx, "RAZORPAY", result));
}

export async function handleRazorpayWebhook(
  raw: Buffer,
  signature: string | null,
  eventId: string | null,
) {
  razorpayCredentials();
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (
    !secret ||
    !verifyRazorpaySignature(raw, signature, secret) ||
    !eventId ||
    eventId.length > 200
  )
    invalid("Webhook authentication failed.");
  const event = z
    .object({
      event: z.string(),
      payload: z.object({
        payment: z.object({ entity: z.unknown() }).optional(),
        refund: z
          .object({
            entity: z.object({
              id: z.string(),
              payment_id: z.string(),
              receipt: z.string().nullish(),
            }),
          })
          .optional(),
      }),
    })
    .parse(JSON.parse(raw.toString()));
  await recordProviderEvent(
    "RAZORPAY",
    eventId,
    event.event,
    raw.toString(),
    async (tx) => {
      if (
        ![
          "payment.authorized",
          "payment.captured",
          "payment.failed",
          "order.paid",
        ].includes(event.event)
      )
        return;
      const result = resultFrom(event.payload.payment?.entity);
      const attempt =
        (await tx.paymentAttempt.findUnique({
          where: { providerOrderId: result.orderId },
          include: { payment: true },
        })) ?? missing("Payment attempt");
      await tx.$queryRaw`SELECT id FROM "User" WHERE id=${attempt.payment.userId}::uuid FOR NO KEY UPDATE`;
      await applyPaymentResult(tx, "RAZORPAY", result);
    },
    event.payload.refund && event.event.startsWith("refund.")
      ? async () => {
          const {
            id,
            payment_id: paymentId,
            receipt,
          } = event.payload.refund!.entity;
          const refund = await db.refund.findFirst({
            where: {
              payment: { provider: "RAZORPAY" },
              OR: [
                { providerRefundId: id },
                ...(receipt ? [{ refundNumber: receipt }] : []),
              ],
            },
          });
          if (refund) {
            const { reconcileRefund } = await import("./refunds");
            await reconcileRefund(refund.id, id, paymentId);
          }
        }
      : undefined,
  );
}

export async function reconcilePayment(actor: Actor, id: unknown) {
  assertRole(actor.role, ["ADMIN"]);
  const paymentId = idSchema.parse(id);
  const payment =
    (await db.payment.findUnique({
      where: { id: paymentId },
      include: {
        paymentAttemptByPayment: {
          where: { providerOrderId: { not: null } },
          select: { providerOrderId: true },
        },
      },
    })) ?? missing("Payment");
  if (payment.provider !== "RAZORPAY")
    conflict("Only Razorpay payments can be reconciled with Razorpay.");
  const { audit } = await import("@/modules/audit/service");
  await withActor(actor, (tx) =>
    audit(tx, actor.id, "PAYMENT_RECONCILE", "Payment", paymentId),
  );
  return reconcilePaymentAttempts(payment);
}

async function reconcilePaymentAttempts(
  payment: {
    userId: string;
    paymentAttemptByPayment: { providerOrderId: string | null }[];
  },
  deadline = performance.now() + 45_000,
) {
  let observed = 0;
  for (const attempt of payment.paymentAttemptByPayment) {
    if (!attempt.providerOrderId) continue;
    const remaining = Math.floor(deadline - performance.now());
    if (remaining <= 0) break;
    const response = await razorpay(
      Math.min(8000, remaining),
    ).orders.fetchPayments(attempt.providerOrderId);
    for (const row of [...response.items].sort(
      (a, b) =>
        Number(b.status === "captured") - Number(a.status === "captured"),
    )) {
      if (!["captured", "failed", "authorized"].includes(row.status)) continue;
      const result = resultFrom(row);
      if (result.orderId !== attempt.providerOrderId)
        conflict("Provider payment order does not match.");
      await db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "User" WHERE id=${payment.userId}::uuid FOR NO KEY UPDATE`;
        await applyPaymentResult(tx, "RAZORPAY", result);
      });
      observed++;
    }
  }
  return { observed };
}

export async function reconcilePendingProviderPayments() {
  const deadline = performance.now() + 45_000;
  const after = new Date(Date.now() - 48 * 60 * 60_000);
  const rows = await db.payment.findMany({
    where: {
      provider: "RAZORPAY",
      status: { in: ["PENDING", "FAILED", "AUTHORIZED", "EXPIRED"] },
      createdAt: { gte: after },
      paymentAttemptByPayment: { some: { providerOrderId: { not: null } } },
    },
    orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
    take: 4,
    select: {
      id: true,
      userId: true,
      paymentAttemptByPayment: {
        where: { providerOrderId: { not: null } },
        select: { providerOrderId: true },
        orderBy: { createdAt: "desc" },
        take: 5,
      },
    },
  });
  let processed = 0,
    failed = 0;
  for (const payment of rows) {
    if (performance.now() >= deadline) break;
    try {
      processed += (await reconcilePaymentAttempts(payment, deadline)).observed;
    } catch {
      failed++;
    }
    await db.payment.update({
      where: { id: payment.id },
      data: { updatedAt: new Date() },
    });
  }
  return { processed, failed };
}
