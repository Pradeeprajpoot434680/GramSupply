import { razorpayCheckoutEnabled } from "@/config/environment";
import { retryTransaction } from "@/lib/transaction";
import { postLedger, postProviderFee } from "@/modules/finance/ledger";
import { Prisma, type PaymentProvider } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { conflict, idSchema, missing } from "@/lib/trade";
import {
  endPendingCheckout,
  hash,
  lockCheckout,
  placeCheckout,
  reference,
  reholdCheckout,
  simulatorEnabled,
} from "@/modules/checkout/service";
import { assertRole } from "@/modules/users/policy";
import { withActor, type Actor } from "@/modules/users/repository";

export type PaymentResult = {
  orderId: string;
  paymentId: string;
  amount: Prisma.Decimal;
  currency: string;
  status: "CAPTURED" | "FAILED" | "AUTHORIZED";
  fee?: Prisma.Decimal;
};

export async function applyPaymentResult(
  tx: Prisma.TransactionClient,
  provider: PaymentProvider,
  result: PaymentResult,
) {
  const initial = await tx.paymentAttempt.findUnique({
    where: { providerOrderId: result.orderId },
    include: { payment: true },
  });
  if (!initial || initial.provider !== provider) missing("Payment attempt");
  const checkout = await lockCheckout(tx, initial.payment.checkoutId);
  const attempt = await tx.paymentAttempt.findUniqueOrThrow({
    where: { id: initial.id },
  });
  const payment = checkout.paymentByCheckout[0];
  if (
    !attempt.amount.eq(result.amount) ||
    !payment.amount.eq(result.amount) ||
    payment.currency !== result.currency
  )
    conflict("Payment amount or currency does not match this checkout.");
  const prior = await tx.paymentAttempt.findUnique({
    where: { providerPaymentId: result.paymentId },
  });
  if (prior && prior.paymentId !== payment.id)
    conflict("Payment belongs to another checkout.");
  if (prior?.status === "CAPTURED") {
    if (
      result.fee &&
      !payment.gatewayFee &&
      !(await tx.refund.findFirst({ where: { attemptId: prior.id } }))
    ) {
      await tx.payment.update({
        where: { id: payment.id },
        data: { gatewayFee: result.fee },
      });
      await postProviderFee(tx, payment.id, result.fee);
    }
    return checkout.id;
  }
  const latest = await tx.paymentAttempt.findFirst({
    where: { paymentId: payment.id, providerOrderId: { not: null } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  const current = latest?.id === attempt.id;
  const observed =
    prior && prior.id !== attempt.id
      ? await tx.paymentAttempt.update({
          where: { id: prior.id },
          data: { status: result.status },
        })
      : attempt.providerPaymentId &&
          attempt.providerPaymentId !== result.paymentId
        ? await tx.paymentAttempt.create({
            data: {
              paymentId: payment.id,
              provider,
              providerReference: result.orderId,
              amount: result.amount,
              currency: result.currency,
              providerPaymentId: result.paymentId,
              status: result.status,
            },
          })
        : await tx.paymentAttempt.update({
            where: { id: attempt.id },
            data: {
              status: result.status,
              providerPaymentId: result.paymentId,
              failureCode:
                result.status === "FAILED" ? "PROVIDER_FAILED" : null,
            },
          });
  if (result.status === "CAPTURED") {
    if (
      checkout.status === "PENDING_PAYMENT" &&
      checkout.expiresAt > new Date() &&
      current
    ) {
      await placeCheckout(tx, checkout.id, "CAPTURED");
      if (result.fee) {
        await tx.payment.update({
          where: { id: payment.id },
          data: { gatewayFee: result.fee },
        });
        await postProviderFee(tx, payment.id, result.fee);
      }
    } else {
      if (
        checkout.status === "PENDING_PAYMENT" &&
        checkout.expiresAt <= new Date()
      )
        await endPendingCheckout(tx, checkout.id, checkout.userId, "EXPIRED");
      const reconciliationRefund = await tx.refund.upsert({
        where: { idempotencyKey: `capture:${result.paymentId}` },
        update: {},
        create: {
          refundNumber: reference("GS-F"),
          paymentId: payment.id,
          attemptId: observed.id,
          amount: result.amount,
          idempotencyKey: `capture:${result.paymentId}`,
          reason: "Capture requires reconciliation outside the active checkout",
        },
      });
      await postLedger(
        tx,
        "Refund",
        reconciliationRefund.id,
        "UNALLOCATED_CAPTURE",
        [
          ["PAYMENT_PROVIDER_CLEARING", result.amount, 0],
          ["REFUND_PAYABLE", 0, result.amount],
        ],
      );
      if (result.fee)
        await postLedger(
          tx,
          "PaymentAttempt",
          observed.id,
          "UNALLOCATED_PROVIDER_FEE",
          [
            ["PAYMENT_PROCESSING_EXPENSE", result.fee, 0],
            ["PAYMENT_PROVIDER_CLEARING", 0, result.fee],
          ],
        );
    }
  }
  if (
    result.status === "FAILED" &&
    current &&
    checkout.status === "PENDING_PAYMENT"
  ) {
    await endPendingCheckout(
      tx,
      checkout.id,
      checkout.userId,
      checkout.expiresAt <= new Date() ? "EXPIRED" : "PAYMENT_FAILED",
    );
  }
  if (
    result.status === "AUTHORIZED" &&
    current &&
    checkout.status === "PENDING_PAYMENT"
  ) {
    await tx.payment.update({
      where: { id: payment.id },
      data: { status: "AUTHORIZED" },
    });
  }
  return checkout.id;
}

export async function recordProviderEvent(
  provider: PaymentProvider,
  providerEventId: string,
  eventType: string,
  payload: string,
  // Event application is database-only. Provider lookups belong in prepare.
  handle: (tx: Prisma.TransactionClient) => Promise<unknown>,
  prepare?: () => Promise<void>,
) {
  const key = { provider, providerEventId };
  const where = { provider_providerEventId: key };
  const payloadHash = hash(payload);
  await db.paymentWebhookEvent.createMany({
    data: { ...key, eventType, payloadHash },
    skipDuplicates: true,
  });
  try {
    if (prepare) {
      const event = await db.paymentWebhookEvent.findUniqueOrThrow({ where });
      if (event.payloadHash !== payloadHash)
        conflict("Provider event identity does not match.");
      if (event.processingStatus === "PROCESSED") return;
      await prepare();
    }
    return await retryTransaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "PaymentWebhookEvent" WHERE provider=${provider}::"PaymentProvider" AND "providerEventId"=${providerEventId} FOR UPDATE`;
      const event = await tx.paymentWebhookEvent.findUniqueOrThrow({ where });
      if (event.payloadHash !== payloadHash)
        conflict("Provider event identity does not match.");
      if (event.processingStatus === "PROCESSED") return;
      await handle(tx);
      await tx.paymentWebhookEvent.update({
        where,
        data: {
          processingStatus: "PROCESSED",
          processingAttempts: { increment: 1 },
          processedAt: new Date(),
          lastError: null,
        },
      });
    });
  } catch (error) {
    await db.paymentWebhookEvent.updateMany({
      where: { ...key, payloadHash, processingStatus: { not: "PROCESSED" } },
      data: {
        processingStatus: "FAILED",
        processingAttempts: { increment: 1 },
        lastError: "Provider event could not be applied. Retry or reconcile.",
      },
    });
    throw error;
  }
}

export function retryPayment(actor: Actor, id: unknown) {
  assertRole(actor.role, ["SHOPKEEPER"]);
  const checkoutId = idSchema.parse(id);
  return withActor(actor, async (tx) => {
    const checkout = await lockCheckout(tx, checkoutId);
    if (checkout.userId !== actor.id) missing("Checkout");
    const payment = checkout.paymentByCheckout[0];
    if (
      checkout.status === "PENDING_PAYMENT" &&
      checkout.expiresAt > new Date()
    )
      return checkoutId;
    if (checkout.status !== "PAYMENT_FAILED" || payment.method !== "ONLINE")
      conflict("This payment cannot be retried.");
    if (
      !(payment.provider === "RAZORPAY"
        ? razorpayCheckoutEnabled()
        : simulatorEnabled())
    )
      conflict("Online payment is unavailable.");
    await reholdCheckout(tx, checkout);
    if (payment.provider === "LOCAL_SIMULATOR")
      await tx.paymentAttempt.create({
        data: {
          paymentId: payment.id,
          provider: payment.provider,
          amount: payment.amount,
          currency: payment.currency,
          status: "PENDING",
          providerOrderId: reference("SIM"),
        },
      });
    return checkoutId;
  });
}

export async function simulatePayment(
  actor: Actor,
  id: unknown,
  input: unknown,
) {
  assertRole(actor.role, ["SHOPKEEPER"]);
  if (!simulatorEnabled()) missing("Payment simulator");
  const checkoutId = idSchema.parse(id);
  const outcome = z
    .enum([
      "success",
      "failure",
      "pending",
      "duplicate",
      "delayed",
      "expired",
      "refresh",
    ])
    .parse(input);
  const checkout =
    (await db.checkoutSession.findFirst({
      where: { id: checkoutId, userId: actor.id },
      include: {
        paymentByCheckout: {
          include: {
            paymentAttemptByPayment: {
              orderBy: [{ createdAt: "desc" }, { id: "desc" }],
              take: 1,
            },
          },
        },
      },
    })) ?? missing("Checkout");
  const payment = checkout.paymentByCheckout[0];
  const attempt = payment?.paymentAttemptByPayment[0];
  if (payment?.provider !== "LOCAL_SIMULATOR" || !attempt?.providerOrderId)
    missing("Payment simulator");
  if (outcome === "pending") return;
  if (outcome === "expired")
    await withActor(actor, async (tx) => {
      const row = await lockCheckout(tx, checkoutId);
      if (row.status !== "PENDING_PAYMENT" && row.status !== "PAYMENT_FAILED")
        conflict("This checkout is no longer pending.");
      await endPendingCheckout(tx, checkoutId, actor.id, "EXPIRED");
    });
  const result: PaymentResult = {
    orderId: attempt.providerOrderId,
    paymentId: `sim_${attempt.id}`,
    amount: attempt.amount,
    currency: attempt.currency,
    status: outcome === "failure" ? "FAILED" : "CAPTURED",
  };
  const eventId =
    outcome === "delayed" || outcome === "refresh"
      ? `${attempt.id}:delayed`
      : `${attempt.id}:${result.status}`;
  if (outcome === "delayed") {
    await db.paymentWebhookEvent.createMany({
      data: {
        provider: "LOCAL_SIMULATOR",
        providerEventId: eventId,
        eventType: "CAPTURED",
        payloadHash: hash(JSON.stringify(result)),
      },
      skipDuplicates: true,
    });
    return;
  }
  if (outcome === "refresh") {
    const event = await db.paymentWebhookEvent.findUnique({
      where: {
        provider_providerEventId: {
          provider: "LOCAL_SIMULATOR",
          providerEventId: eventId,
        },
      },
    });
    if (!event || event.receivedAt.getTime() + 3000 > Date.now()) return;
  }
  const handle = async (tx: Prisma.TransactionClient) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id=${actor.id}::uuid FOR NO KEY UPDATE`;
    await applyPaymentResult(tx, "LOCAL_SIMULATOR", result);
  };
  const apply = () =>
    recordProviderEvent(
      "LOCAL_SIMULATOR",
      eventId,
      result.status,
      JSON.stringify(result),
      handle,
    );
  await apply();
  if (outcome === "duplicate") await apply();
}
