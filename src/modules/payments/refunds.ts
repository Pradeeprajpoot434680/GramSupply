import { assertCommerceWritable } from "@/modules/operations/maintenance";
import { rateLimit } from "@/lib/rate-limit";
import { postLedger } from "@/modules/finance/ledger";
import { z } from "zod";
import { db } from "@/lib/db";
import { conflict, idSchema, missing } from "@/lib/trade";
import { lockCheckout, simulatorEnabled } from "@/modules/checkout/service";
import { audit } from "@/modules/audit/service";
import { notify } from "@/modules/notifications/service";
import { assertRole } from "@/modules/users/policy";
import { withActor, type Actor } from "@/modules/users/repository";
import { createProviderRefund } from "./refund-provider";
import { paise } from "./razorpay";
import { razorpay } from "./razorpay-client";

async function refundContext(id: string) {
  const refund =
    (await db.refund.findUnique({
      where: { id },
      include: { payment: true, attempt: true },
    })) ?? missing("Refund");
  const attempt =
    refund.attempt ??
    (await db.paymentAttempt.findFirst({
      where: {
        paymentId: refund.paymentId,
        status: "CAPTURED",
        refundByAttempt: { none: { orderId: null } },
      },
      orderBy: { createdAt: "asc" },
    }));
  return { refund, attempt };
}

async function finishRefund(
  id: string,
  providerRefundId: string,
  status: "PROCESSED" | "FAILED" | "PROCESSING",
) {
  const { refund: initial } = await refundContext(id);
  await db.$transaction(async (tx) => {
    const checkout = await lockCheckout(tx, initial.payment.checkoutId);
    const refund = await tx.refund.findUniqueOrThrow({ where: { id } });
    if (refund.status === "PROCESSED" || refund.status === "REJECTED") return;
    if (refund.providerRefundId && refund.providerRefundId !== providerRefundId)
      conflict("Refund identity does not match.");
    await tx.refund.update({
      where: { id },
      data: {
        providerRefundId,
        status,
        processedAt: status === "PROCESSED" ? new Date() : null,
        lastError:
          status === "FAILED" ? "The provider reported a failed refund." : null,
      },
    });
    if (status !== "PROCESSED") return;
    await postLedger(tx, "Refund", refund.id, "REFUND_PROCESSED", [
      ["REFUND_PAYABLE", refund.amount, 0],
      ["PAYMENT_PROVIDER_CLEARING", 0, refund.amount],
    ]);
    if (!refund.orderId) return;
    const payment = checkout.paymentByCheckout[0];
    const refundedAmount = payment.refundedAmount.plus(refund.amount);
    if (refundedAmount.gt(payment.capturedAmount))
      conflict("Refund would exceed the captured amount.");
    await tx.payment.update({
      where: { id: payment.id },
      data: {
        refundedAmount,
        status: refundedAmount.eq(payment.capturedAmount)
          ? "REFUNDED"
          : "PARTIALLY_REFUNDED",
      },
    });
    const order = await tx.order.update({
      where: { id: refund.orderId },
      data: { paymentStatus: "REFUNDED" },
    });
    await tx.paymentAllocation.update({
      where: {
        paymentId_orderId: { paymentId: payment.id, orderId: order.id },
      },
      data: { refundedAmount: { increment: refund.amount } },
    });
    await notify(
      tx,
      order.shopkeeperId,
      "REFUND_COMPLETED",
      "Refund completed",
      refund.refundNumber,
      "Order",
      order.id,
    );
    await notify(
      tx,
      order.wholesalerId,
      "REFUND_COMPLETED",
      "Store order refund completed",
      order.orderNumber,
      "Order",
      order.id,
    );
  });
}

export async function reconcileRefund(
  id: string,
  providerRefundId: string,
  paymentId?: string,
) {
  const { refund, attempt } = await refundContext(id);
  if (
    refund.payment.provider !== "RAZORPAY" ||
    !attempt?.providerPaymentId ||
    (paymentId && paymentId !== attempt.providerPaymentId)
  )
    conflict("Refund does not match its payment.");
  const observed = await razorpay().payments.fetchRefund(
    attempt.providerPaymentId,
    providerRefundId,
  );
  if (
    observed.amount !== paise(refund.amount) ||
    observed.currency !== refund.payment.currency ||
    observed.payment_id !== attempt.providerPaymentId ||
    observed.receipt !== refund.refundNumber
  )
    conflict("Provider refund does not match this request.");
  await finishRefund(
    id,
    observed.id,
    observed.status === "processed"
      ? "PROCESSED"
      : observed.status === "failed"
        ? "FAILED"
        : "PROCESSING",
  );
}

async function findProviderRefund(paymentId: string, receipt: string) {
  const { items } = await razorpay().payments.fetchMultipleRefund(paymentId, {
    count: 100,
  });
  const matches = items.filter((row) => row.receipt === receipt);
  if (matches.length > 1)
    conflict(
      "Several provider refunds share this receipt. Investigate before retrying.",
    );
  return matches[0];
}

export async function runRefund(id: string) {
  const { refund, attempt } = await refundContext(id);
  if (refund.status === "PROCESSED" || refund.status === "REJECTED") return;
  if (refund.payment.provider === "LOCAL_SIMULATOR" && simulatorEnabled()) {
    await finishRefund(
      id,
      refund.providerRefundId ?? `sim_refund_${id}`,
      "PROCESSED",
    );
    return;
  }
  if (refund.payment.provider !== "RAZORPAY" || !attempt?.providerPaymentId)
    conflict("Refund payment needs reconciliation.");
  if (refund.providerRefundId)
    return reconcileRefund(id, refund.providerRefundId);
  const providerPaymentId = attempt.providerPaymentId;
  const requestKey =
    refund.providerRequestKey ??
    (refund.status === "REQUESTED" ? refund.id : null);
  const claim = await db.refund.updateMany({
    where: {
      id,
      providerRefundId: null,
      providerRequestKey: refund.providerRequestKey,
      OR: [
        { status: { in: ["REQUESTED", "FAILED"] } },
        {
          status: "PROCESSING",
          updatedAt: { lt: new Date(Date.now() - 60_000) },
        },
      ],
    },
    data: {
      status: "PROCESSING",
      lastError: null,
      providerRequestKey: requestKey,
    },
  });
  if (!claim.count) return;
  try {
    const existing =
      refund.status === "REQUESTED"
        ? undefined
        : await findProviderRefund(providerPaymentId, refund.refundNumber);
    if (!existing && !requestKey)
      conflict(
        "A prior provider request is unresolved. Verify its receipt before any new refund.",
      );
    const observed =
      existing ??
      (await createProviderRefund({
        paymentId: providerPaymentId,
        amount: paise(refund.amount),
        receipt: refund.refundNumber,
        requestKey: requestKey!,
      }));
    await db.refund.updateMany({
      where: { id, providerRefundId: null, status: "PROCESSING" },
      data: { providerRefundId: observed.id },
    });
    await reconcileRefund(id, observed.id);
  } catch (error) {
    await db.refund.updateMany({
      where: { id, status: "PROCESSING", providerRefundId: null },
      data: {
        status: "FAILED",
        lastError:
          "Check provider records before retrying this refund reference.",
      },
    });
    throw error;
  }
}

export async function adminRetryRefund(actor: Actor, input: unknown) {
  assertRole(actor.role, ["ADMIN"]);
  await rateLimit("payments.refund", actor.id, 20, 600);
  const id = idSchema.parse(input);
  await withActor(actor, async (tx) => {
    await assertCommerceWritable(tx);
    if (!(await tx.refund.findUnique({ where: { id }, select: { id: true } })))
      missing("Refund");
    await tx.refund.update({ where: { id }, data: { approvedById: actor.id } });
    await audit(tx, actor.id, "REFUND_RECONCILE", "Refund", id);
  });
  await runRefund(id);
}

export async function simulateRefund(
  actor: Actor,
  input: unknown,
  outcome: unknown,
) {
  assertRole(actor.role, ["SHOPKEEPER", "ADMIN"]);
  if (!simulatorEnabled()) missing("Refund simulator");
  const id = idSchema.parse(input);
  const status = z.enum(["success", "failure", "pending"]).parse(outcome);
  const { refund } = await refundContext(id);
  if (
    refund.payment.provider !== "LOCAL_SIMULATOR" ||
    (actor.role !== "ADMIN" && refund.payment.userId !== actor.id)
  )
    missing("Refund");
  await finishRefund(
    id,
    refund.providerRefundId ?? `sim_refund_${id}`,
    status === "success"
      ? "PROCESSED"
      : status === "failure"
        ? "FAILED"
        : "PROCESSING",
  );
}

export async function reconcilePendingProviderRefunds() {
  const rows = await db.refund.findMany({
    where: {
      payment: { provider: "RAZORPAY" },
      OR: [
        { status: "PROCESSING", providerRefundId: { not: null } },
        {
          status: { in: ["PROCESSING", "FAILED"] },
          providerRefundId: null,
          providerRequestKey: { not: null },
          updatedAt: { lt: new Date(Date.now() - 60_000) },
        },
      ],
    },
    orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
    select: { id: true, providerRefundId: true },
    take: 6,
  });
  let processed = 0,
    failed = 0;
  for (const row of rows) {
    try {
      let providerRefundId = row.providerRefundId;
      if (!providerRefundId) {
        const { refund, attempt } = await refundContext(row.id);
        if (attempt?.providerPaymentId)
          providerRefundId =
            (
              await findProviderRefund(
                attempt.providerPaymentId,
                refund.refundNumber,
              )
            )?.id ?? null;
      }
      if (!providerRefundId) conflict("Provider refund is still unconfirmed.");
      await reconcileRefund(row.id, providerRefundId);
      processed++;
    } catch {
      failed++;
      await db.refund.updateMany({
        where: { id: row.id, status: { in: ["PROCESSING", "FAILED"] } },
        data: { updatedAt: new Date() },
      });
    }
  }
  return { processed, failed };
}
