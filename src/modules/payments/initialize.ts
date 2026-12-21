import { missing, conflict } from "@/lib/trade";
import { getCheckout, simulatorEnabled } from "@/modules/checkout/service";
import { assertRole } from "@/modules/users/policy";
import type { Actor } from "@/modules/users/repository";
import { initializeRazorpay } from "./razorpay";

export async function initializePayment(actor: Actor, checkoutId: unknown) {
  assertRole(actor.role, ["SHOPKEEPER"]);
  const checkout = await getCheckout(actor, checkoutId);
  const payment = checkout.paymentByCheckout[0] ?? missing("Payment");
  if (payment.provider === "MANUAL_COD") return payment;
  if (checkout.status !== "PENDING_PAYMENT" || checkout.expiresAt <= new Date())
    conflict("This checkout cannot initialize payment.");
  if (payment.provider === "RAZORPAY")
    return {
      ...(await initializeRazorpay(actor, checkout.id)),
      provider: payment.provider,
    };
  if (!simulatorEnabled()) missing("Payment simulator");
  return payment;
}
