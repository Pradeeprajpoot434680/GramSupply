import { randomUUID } from "node:crypto";
import { db } from "../src/lib/db";
import { saveAddress } from "../src/modules/addresses/service";
import { addToCart } from "../src/modules/cart/service";
import {
  confirmCheckout,
  expireCheckouts,
  getCheckout,
  quoteCheckout,
  simulatorEnabled,
} from "../src/modules/checkout/service";
import { updateOrder } from "../src/modules/orders/service";
import { simulatePayment } from "../src/modules/payments/service";
import { runRefund } from "../src/modules/payments/refunds";

const scenarios = [
  "placed",
  "accepted",
  "processing",
  "packed",
  "ready",
  "cancelled",
  "rejected",
  "partial",
  "failed",
  "expired",
  "pending",
] as const;

export async function seedCheckout() {
  if (
    !simulatorEnabled() ||
    ![undefined, "", "local"].includes(process.env.PAYMENT_PROVIDER)
  )
    throw new Error(
      "Checkout fixtures require the local development payment provider.",
    );
  const demo = await db.user.findUniqueOrThrow({
    where: { email: "shopkeeper@example.test" },
    select: { passwordHash: true },
  });
  const seller = await db.user.findUniqueOrThrow({
    where: { email: "wholesaler@example.test" },
    select: { id: true, role: true },
  });
  const listings = await db.storeProduct.findMany({
    where: {
      store: {
        ownerId: seller.id,
        name: { in: ["Fictional Rampura Trading", "Pushkar Dry Goods Hub"] },
      },
      product: { sku: "PARLEG-100G-C120" },
      status: "ACTIVE",
    },
    orderBy: { id: "asc" },
  });
  if (listings.length !== 2)
    throw new Error(
      "The checkout fixtures require the two marketplace seed listings.",
    );
  const milestones = [
    "PLACED",
    "ACCEPTED",
    "PROCESSING",
    "PACKED",
    "READY_FOR_PICKUP",
  ];
  for (const scenario of scenarios) {
    const email = `checkout-${scenario}@example.test`;
    const actor = await db.user.upsert({
      where: { email },
      update: {},
      create: {
        email,
        name: `Checkout demo ${scenario}`,
        passwordHash: demo.passwordHash,
        role: "SHOPKEEPER",
        shopkeeper: {
          create: {
            shopName: `Checkout demo ${scenario}`,
            preferredSearchRadiusKm: 20,
          },
        },
      },
      select: { id: true, role: true },
    });
    if (
      await db.checkoutSession.findFirst({
        where: { userId: actor.id },
        select: { id: true },
      })
    )
      continue;
    const address =
      (await db.address.findFirst({ where: { userId: actor.id } })) ??
      (await saveAddress(actor, {
        label: "Checkout demonstration",
        contactName: "Anita Patil",
        contactPhone: "9876501001",
        addressLine1: "17 Demonstration Market Road",
        addressLine2: "",
        village: "",
        landmark: "",
        city: "Ajmer",
        district: "Ajmer",
        state: "Rajasthan",
        postalCode: "305001",
        latitude: "26.4499",
        longitude: "74.6399",
      }));
    const selected = scenario === "partial" ? listings : [listings[0]];
    for (const listing of selected) {
      const prior = await db.cartItem.findFirst({
        where: { cart: { userId: actor.id }, storeProductId: listing.id },
      });
      if (!prior)
        await addToCart(actor, { listingId: listing.id, quantity: 2 });
    }
    const { quoteHash } = await quoteCheckout(actor, address.id);
    const checkout = await confirmCheckout(actor, {
      addressId: address.id,
      quoteHash,
      idempotencyKey: randomUUID(),
      method: "ONLINE",
    });
    if (scenario === "pending") continue;
    if (scenario === "expired") {
      await db.checkoutSession.update({
        where: { id: checkout.id },
        data: { expiresAt: new Date(0) },
      });
      await expireCheckouts();
      continue;
    }
    await simulatePayment(
      actor,
      checkout.id,
      scenario === "failed" ? "failure" : "success",
    );
    if (scenario === "failed") continue;
    const order = (await getCheckout(actor, checkout.id)).orderByCheckout[0];
    if (
      scenario === "cancelled" ||
      scenario === "partial" ||
      scenario === "rejected"
    ) {
      const refund = await updateOrder(
        scenario === "rejected" ? seller : actor,
        order.id,
        {
          action: scenario === "rejected" ? "reject" : "cancel",
          expectedStatus: "PLACED",
          reason: "Local fixture cancellation",
        },
      );
      if (refund && scenario !== "partial") await runRefund(refund);
      continue;
    }
    const steps = [
      "placed",
      "accepted",
      "processing",
      "packed",
      "ready",
    ].indexOf(scenario);
    for (const expectedStatus of milestones.slice(0, steps))
      await updateOrder(seller, order.id, {
        action: "advance",
        expectedStatus,
      });
  }
}
