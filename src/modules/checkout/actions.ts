"use server";
import { requireAnyRole, requireRole } from "@/lib/authorization";
import { safeError } from "@/lib/errors";
import { cancelCheckout, confirmCheckout } from "./service";
import { retryPayment, simulatePayment } from "@/modules/payments/service";
import {
  initializeRazorpay,
  reconcilePayment,
  verifyRazorpay,
} from "@/modules/payments/razorpay";
import { adminRetryRefund } from "@/modules/payments/refunds";
import {
  reorder,
  reviewCancellation,
  updateOrder,
} from "@/modules/orders/service";

async function result<T>(work: () => Promise<T>) {
  try {
    return { ok: true as const, data: await work() };
  } catch (error) {
    return { ok: false as const, error: safeError(error).message };
  }
}
export async function confirmAction(input: unknown) {
  return result(
    async () =>
      (await confirmCheckout(await requireRole("SHOPKEEPER"), input)).id,
  );
}
export async function checkoutAction(
  id: string,
  action: "cancel" | "retry" | "simulate",
  value?: string,
) {
  return result(async () => {
    const actor = await requireRole("SHOPKEEPER");
    if (action === "cancel") await cancelCheckout(actor, id);
    else if (action === "retry") await retryPayment(actor, id);
    else if (action === "simulate") await simulatePayment(actor, id, value);
  });
}
export async function razorpayStartAction(id: string) {
  return result(async () =>
    initializeRazorpay(await requireRole("SHOPKEEPER"), id),
  );
}
export async function razorpayVerifyAction(id: string, value: unknown) {
  return result(async () => {
    await verifyRazorpay(await requireRole("SHOPKEEPER"), id, value);
  });
}
export async function orderAction(id: string, input: unknown) {
  return result(async () =>
    updateOrder(
      await requireAnyRole(["SHOPKEEPER", "WHOLESALER", "ADMIN"]),
      id,
      input,
    ),
  );
}
export async function reorderAction(id: string) {
  return result(async () => reorder(await requireRole("SHOPKEEPER"), id));
}
export async function refundAction(id: string) {
  return result(async () => {
    await adminRetryRefund(await requireRole("ADMIN"), id);
  });
}

export async function reconcilePaymentAction(id: string) {
  return result(async () => reconcilePayment(await requireRole("ADMIN"), id));
}

export async function cancellationReviewAction(id: string, input: unknown) {
  return result(async () => {
    await reviewCancellation(
      await requireAnyRole(["SHOPKEEPER", "WHOLESALER", "ADMIN"]),
      id,
      input,
    );
  });
}
