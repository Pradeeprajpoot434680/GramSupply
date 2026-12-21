import { createHmac, randomUUID } from "node:crypto";
import { beforeAll, afterAll, describe, expect, it, vi } from "vitest";
import { Prisma, type PrismaClient } from "@prisma/client";
import type { Actor } from "@/modules/users/repository";
import { address } from "./fixtures";
import { storeInput, productInput, listingInput } from "./trade-fixtures";

const url = process.env.TEST_DATABASE_URL;
describe.skipIf(!url)("Phase 4 checkout using isolated PostGIS", () => {
  let db: PrismaClient;
  let checkout: typeof import("@/modules/checkout/service");
  let orders: typeof import("@/modules/orders/service");
  let payments: typeof import("@/modules/payments/service");
  let refunds: typeof import("@/modules/payments/refunds");
  let cart: typeof import("@/modules/cart/service");
  let seller: Actor, buyer: Actor, other: Actor;
  let addressId: string, otherAddressId: string, first: string, second: string;
  const mark = randomUUID().slice(0, 8);
  beforeAll(async () => {
    const parsed = new URL(url!);
    if (
      parsed.pathname !== "/gramsupply_test" ||
      !["127.0.0.1", "localhost", "[::1]"].includes(parsed.hostname) ||
      url === process.env.DATABASE_URL ||
      url === process.env.DIRECT_URL
    )
      throw new Error("Use a separate loopback gramsupply_test database.");
    process.env.DATABASE_URL = url;
    vi.stubEnv("PAYMENT_PROVIDER", "local");
    vi.stubEnv("ENABLE_CASH_ON_DELIVERY", "true");
    ({ db } = await import("@/lib/db"));
    expect(await db.$queryRaw`SELECT current_database() AS name`).toEqual([
      { name: "gramsupply_test" },
    ]);
    [checkout, orders, payments, refunds, cart] = await Promise.all([
      import("@/modules/checkout/service"),
      import("@/modules/orders/service"),
      import("@/modules/payments/service"),
      import("@/modules/payments/refunds"),
      import("@/modules/cart/service"),
    ]);
    const store = await import("@/modules/stores/service");
    const catalog = await import("@/modules/catalog/service");
    const listings = await import("@/modules/store-products/service");
    const { saveAddress } = await import("@/modules/addresses/service");
    const make = (role: Actor["role"], suffix: string) =>
      db.user.create({
        data: {
          role,
          email: `${mark}-checkout-${suffix}@example.test`,
          name: suffix,
          passwordHash: "test-only",
          ...(role === "SHOPKEEPER"
            ? { shopkeeper: { create: {} } }
            : role === "WHOLESALER"
              ? { wholesaler: { create: { onboardingCompleted: true } } }
              : {}),
        },
        select: { id: true, role: true },
      });
    [seller, buyer, other] = await Promise.all([
      make("WHOLESALER", "seller"),
      make("SHOPKEEPER", "buyer"),
      make("SHOPKEEPER", "other"),
    ]);
    const admin = await make("ADMIN", "admin");
    addressId = (
      await saveAddress(buyer, {
        ...address,
        latitude: "26.4499",
        longitude: "74.6399",
      })
    ).id;
    otherAddressId = (
      await saveAddress(other, {
        ...address,
        latitude: "26.4499",
        longitude: "74.6399",
      })
    ).id;
    await store.verifyWholesaler(admin, seller.id);
    const category = await catalog.saveCategory(admin, {
      name: `Checkout ${mark}`,
      slug: `checkout-${mark}`,
      isActive: true,
      displayOrder: 0,
    });
    const product = await catalog.saveProduct(admin, {
      ...productInput(category.id, `CHECK-${mark.toUpperCase()}`),
      taxRate: "5",
    });
    const { updateProductDeliveryCost } =
      await import("@/modules/delivery-pricing/service");
    await updateProductDeliveryCost(admin, product.id, "11.25");
    const makeListing = async (name: string) => {
      const location = await store.saveStore(
        seller,
        storeInput(`Checkout ${name} ${mark}`),
      );
      await store.reviewStore(admin, location.id, { operation: "APPROVE" });
      return (
        await listings.createListing(
          seller,
          location.id,
          listingInput(product.id, 6),
        )
      ).id;
    };
    first = await makeListing("first");
    second = await makeListing("second");
  }, 25_000);
  afterAll(async () => {
    vi.unstubAllEnvs();
    await db?.$disconnect();
  });

  const request = async (actor: Actor, id: string, method = "ONLINE") => ({
    addressId: id,
    method,
    quoteHash: (await checkout.quoteCheckout(actor, id)).quoteHash,
    idempotencyKey: randomUUID(),
  });
  const stock = async (id: string) =>
    (await db.storeProduct.findUniqueOrThrow({ where: { id } })).reservedStock;
  it("rolls back the entire checkout when the second reservation cannot be written", async () => {
    await cart.addToCart(buyer, { listingId: first, quantity: 2 });
    await cart.addToCart(buyer, { listingId: second, quantity: 2 });
    const input = await request(buyer, addressId);
    await db.$executeRaw`CREATE FUNCTION public.gramsupply_test_second_reservation()
      RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF EXISTS (
          SELECT 1 FROM "CheckoutSession" c JOIN "User" u ON u.id=c."userId"
          JOIN "InventoryReservation" r ON r."checkoutId"=c.id
          WHERE c.id=NEW."checkoutId" AND u.email LIKE '%-checkout-buyer@example.test'
        ) THEN
          RAISE EXCEPTION 'fixture second reservation failure';
        END IF;
        RETURN NEW;
      END $$`;
    await db.$executeRaw`CREATE TRIGGER gramsupply_test_second_reservation
      BEFORE INSERT ON "InventoryReservation" FOR EACH ROW
      EXECUTE FUNCTION public.gramsupply_test_second_reservation()`;
    try {
      await expect(checkout.confirmCheckout(buyer, input)).rejects.toThrow();
      expect(
        await db.checkoutSession.count({ where: { userId: buyer.id } }),
      ).toBe(0);
      expect(await db.order.count({ where: { shopkeeperId: buyer.id } })).toBe(
        0,
      );
      expect(await db.payment.count({ where: { userId: buyer.id } })).toBe(0);
      expect(await stock(first)).toBe(0);
      expect(await stock(second)).toBe(0);
    } finally {
      await db.$executeRaw`DROP TRIGGER gramsupply_test_second_reservation ON "InventoryReservation"`;
      await db.$executeRaw`DROP FUNCTION public.gramsupply_test_second_reservation()`;
      await cart.removeCartLines(buyer);
    }
  });

  it("atomically splits, deduplicates, preserves later cart quantities and refunds only the cancelled store", async () => {
    await cart.addToCart(buyer, { listingId: first, quantity: 2 });
    await cart.addToCart(buyer, { listingId: second, quantity: 2 });
    await expect(
      checkout.quoteCheckout(buyer, otherAddressId),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    const input = await request(buyer, addressId);
    const [a, b] = await Promise.all([
      checkout.confirmCheckout(buyer, input),
      checkout.confirmCheckout(buyer, input),
    ]);
    expect(a.id).toBe(b.id);
    expect(a.totalAmount.toFixed(2)).toBe("1845.00");
    expect(a.taxAmount.toFixed(2)).toBe("85.72");
    await expect(
      checkout.confirmCheckout(buyer, { ...input, method: "CASH_ON_DELIVERY" }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(await stock(first)).toBe(2);
    expect(await orders.orderList(seller, {})).toHaveLength(0);
    await cart.addToCart(buyer, { listingId: first, quantity: 1 });
    await Promise.all([
      payments.simulatePayment(buyer, a.id, "duplicate"),
      payments.simulatePayment(buyer, a.id, "success"),
    ]);
    const placed = await checkout.getCheckout(buyer, a.id);
    expect(placed.status).toBe("CONFIRMED");
    expect(placed.orderByCheckout.map((order) => order.status)).toEqual([
      "PLACED",
      "PLACED",
    ]);
    const oldest = await orders.shopkeeperOrderPage(buyer, {
      cursor: "start",
      pageSize: "1",
    });
    expect(oldest.nextCursor).toBeTruthy();
    const next = await orders.shopkeeperOrderPage(buyer, {
      cursor: oldest.nextCursor!,
      pageSize: "1",
    });
    expect(next.nextCursor).toBeNull();
    expect(
      new Set([...oldest.items, ...next.items].map(({ id }) => id)),
    ).toEqual(new Set(placed.orderByCheckout.map(({ id }) => id)));
    await expect(
      orders.shopkeeperOrderPage(other, { cursor: oldest.nextCursor! }),
    ).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
    });
    expect(await cart.cartCount(buyer.id)).toBe(1);
    expect(
      await db.paymentAllocation.count({
        where: { paymentId: placed.paymentByCheckout[0].id },
      }),
    ).toBe(2);
    const picked = placed.orderByCheckout[0];
    await expect(orders.getOrder(other, picked.id)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    const refundId = await orders.updateOrder(buyer, picked.id, {
      action: "cancel",
      expectedStatus: "PLACED",
      reason: "Duplicate shop supply",
    });
    expect(refundId).toBeTruthy();
    await refunds.simulateRefund(buyer, refundId, "failure");
    expect(
      (await db.refund.findUniqueOrThrow({ where: { id: refundId! } })).status,
    ).toBe("FAILED");
    await Promise.all([
      refunds.runRefund(refundId!),
      refunds.runRefund(refundId!),
    ]);
    const updated = await checkout.getCheckout(buyer, a.id);
    expect(updated.status).toBe("PARTIALLY_CANCELLED");
    expect(
      updated.paymentByCheckout[0].refundedAmount.eq(
        new Prisma.Decimal("922.50"),
      ),
    ).toBe(true);
    const surviving = updated.orderByCheckout.find(
      (order) => order.id !== picked.id,
    )!;
    for (const status of ["PLACED", "ACCEPTED", "PROCESSING", "PACKED"])
      await orders.updateOrder(seller, surviving.id, {
        action: "advance",
        expectedStatus: status,
      });
    const packed = await orders.getOrder(seller, surviving.id);
    expect(packed.status).toBe("READY_FOR_PICKUP");
    expect(packed.orderStatusHistoryByOrder).toHaveLength(6);
    expect(packed.invoiceByOrder.map((row) => row.documentType).sort()).toEqual(
      ["ORDER_RECEIPT", "PAYMENT_RECEIPT"],
    );
    expect((await orders.reorder(buyer, picked.id)).added).toBe(1);
    const administrator: Actor = {
      id: (
        await db.user.findUniqueOrThrow({
          where: { email: `${mark}-checkout-admin@example.test` },
        })
      ).id,
      role: "ADMIN",
    };
    await expect(
      orders.updateOrder(buyer, surviving.id, {
        action: "cancel",
        expectedStatus: "READY_FOR_PICKUP",
        reason: "Fixture request",
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    await Promise.all([
      orders.reviewCancellation(buyer, surviving.id, {
        action: "request",
        reason: "Fixture request",
      }),
      orders.reviewCancellation(buyer, surviving.id, {
        action: "request",
        reason: "Fixture request",
      }),
    ]);
    expect(
      (await orders.orderList(administrator, { cancellation: "pending" })).some(
        (row) => row.id === surviving.id,
      ),
    ).toBe(true);
    expect(
      await db.auditLog.count({
        where: { entityId: surviving.id, action: "CANCELLATION_REQUESTED" },
      }),
    ).toBe(1);
    await orders.updateOrder(administrator, surviving.id, {
      action: "cancel",
      expectedStatus: "READY_FOR_PICKUP",
      reason: "Fixture request approved",
    });
    expect(
      (await orders.getOrder(buyer, surviving.id)).cancellationReviewStatus,
    ).toBe("APPROVED");
    await cart.removeCartLines(buyer);
  }, 20_000);

  it("releases failed and expired reservations; late capture is recorded without placing an order", async () => {
    await cart.addToCart(buyer, { listingId: first, quantity: 2 });
    const initial = await checkout.confirmCheckout(
      buyer,
      await request(buyer, addressId),
    );
    await payments.simulatePayment(buyer, initial.id, "failure");
    expect(await stock(first)).toBe(0);
    expect(await cart.cartCount(buyer.id)).toBe(2);
    await payments.retryPayment(buyer, initial.id);
    expect(await stock(first)).toBe(2);
    await db.checkoutSession.update({
      where: { id: initial.id },
      data: { expiresAt: new Date(0) },
    });
    await Promise.all([
      checkout.expireCheckouts(),
      checkout.expireCheckouts(),
      payments.simulatePayment(buyer, initial.id, "success"),
    ]);
    expect(await stock(first)).toBe(0);
    expect((await checkout.getCheckout(buyer, initial.id)).status).toBe(
      "EXPIRED",
    );
    expect(
      await db.refund.count({
        where: { payment: { checkoutId: initial.id }, orderId: null },
      }),
    ).toBe(1);
    await cart.removeCartLines(buyer);
  });

  it("does not oversell competing users and allows COD after releasing the winner", async () => {
    await Promise.all([
      cart.addToCart(buyer, { listingId: first, quantity: 4 }),
      cart.addToCart(other, { listingId: first, quantity: 4 }),
    ]);
    const [a, b] = await Promise.all([
      request(buyer, addressId),
      request(other, otherAddressId),
    ]);
    const results = await Promise.allSettled([
      checkout.confirmCheckout(buyer, a),
      checkout.confirmCheckout(other, b),
    ]);
    expect(
      results.filter((result) => result.status === "fulfilled"),
    ).toHaveLength(1);
    expect(await stock(first)).toBe(4);
    const index = results.findIndex((result) => result.status === "fulfilled");
    const winner = results[index] as PromiseFulfilledResult<
      Awaited<ReturnType<typeof checkout.confirmCheckout>>
    >;
    await checkout.cancelCheckout(index === 0 ? buyer : other, winner.value.id);
    const cod = await checkout.confirmCheckout(
      buyer,
      await request(buyer, addressId, "CASH_ON_DELIVERY"),
    );
    expect(cod.status).toBe("CONFIRMED");
    const current = await checkout.getCheckout(buyer, cod.id);
    expect(current.paymentByCheckout[0].status).toBe("PENDING");
    expect(current.paymentByCheckout[0].capturedAmount.isZero()).toBe(true);
  });

  it("verifies signed gateway events and rejects inconsistent or stale payment results", async () => {
    vi.stubEnv("PAYMENT_PROVIDER", "razorpay");
    vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_fixture");
    vi.stubEnv("RAZORPAY_KEY_SECRET", "fixture-key");
    vi.stubEnv("RAZORPAY_WEBHOOK_SECRET", "fixture-webhook");
    try {
      await cart.addToCart(buyer, { listingId: second, quantity: 2 });
      const session = await checkout.confirmCheckout(
        buyer,
        await request(buyer, addressId),
      );
      const payment = await db.payment.findUniqueOrThrow({
        where: { checkoutId: session.id },
      });
      const orderId = `order_${randomUUID()}`;
      const paymentId = `pay_${randomUUID()}`;
      await db.paymentAttempt.create({
        data: {
          paymentId: payment.id,
          amount: payment.amount,
          currency: "INR",
          provider: "RAZORPAY",
          status: "PENDING",
          providerOrderId: orderId,
        },
      });
      const { handleRazorpayWebhook, paise } =
        await import("@/modules/payments/razorpay");
      function event(
        status: string,
        amount = paise(payment.amount),
        currency = "INR",
      ) {
        const raw = Buffer.from(
          JSON.stringify({
            event: `payment.${status}`,
            payload: {
              payment: {
                entity: {
                  id: paymentId,
                  order_id: orderId,
                  amount,
                  currency,
                  status,
                },
              },
            },
          }),
        );
        return {
          raw,
          signature: createHmac("sha256", "fixture-webhook")
            .update(raw)
            .digest("hex"),
        };
      }
      const captured = event("captured");
      await expect(
        handleRazorpayWebhook(captured.raw, "invalid", randomUUID()),
      ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
      for (const mismatch of [
        event("captured", 1),
        event("captured", paise(payment.amount), "USD"),
      ])
        await expect(
          handleRazorpayWebhook(mismatch.raw, mismatch.signature, randomUUID()),
        ).rejects.toMatchObject({ code: "CONFLICT" });
      const authorized = event("authorized");
      await handleRazorpayWebhook(
        authorized.raw,
        authorized.signature,
        randomUUID(),
      );
      expect((await checkout.getCheckout(buyer, session.id)).status).toBe(
        "PENDING_PAYMENT",
      );
      const id = randomUUID();
      await Promise.all([
        handleRazorpayWebhook(captured.raw, captured.signature, id),
        handleRazorpayWebhook(captured.raw, captured.signature, id),
      ]);
      await handleRazorpayWebhook(
        authorized.raw,
        authorized.signature,
        randomUUID(),
      );
      const final = await checkout.getCheckout(buyer, session.id);
      expect(final.status).toBe("CONFIRMED");
      expect(final.paymentByCheckout[0].status).toBe("CAPTURED");
      expect(
        await db.paymentAllocation.count({ where: { paymentId: payment.id } }),
      ).toBe(1);
      const refundId = await orders.updateOrder(
        buyer,
        final.orderByCheckout[0].id,
        {
          action: "cancel",
          expectedStatus: "PLACED",
          reason: "Fictional refund recovery",
        },
      );
      const refund = await db.refund.update({
        where: { id: refundId! },
        data: {
          providerRequestKey: refundId!,
          status: "FAILED",
          updatedAt: new Date(0),
        },
      });
      const observed = {
        id: "rfnd_fixture",
        payment_id: paymentId,
        amount: paise(refund.amount),
        currency: "INR",
        receipt: refund.refundNumber,
        status: "processed",
      };
      const lookup = vi.fn<typeof fetch>(async (url) =>
        Response.json(
          String(url).endsWith("?count=100") ? { items: [observed] } : observed,
        ),
      );
      vi.stubGlobal("fetch", lookup);
      expect(await refunds.reconcilePendingProviderRefunds()).toEqual({
        processed: 1,
        failed: 0,
      });
      expect(lookup.mock.calls.map(([, init]) => init?.method)).toEqual([
        "GET",
        "GET",
      ]);
      expect(
        await db.refund.findUnique({ where: { id: refund.id } }),
      ).toMatchObject({
        status: "PROCESSED",
        providerRefundId: observed.id,
      });
      expect(
        await db.ledgerTransaction.count({
          where: { referenceId: refund.id, eventType: "REFUND_PROCESSED" },
        }),
      ).toBe(1);
    } finally {
      vi.unstubAllGlobals();
      vi.stubEnv("PAYMENT_PROVIDER", "local");
    }
  }, 20_000);
  it("blocks new production test checkout and leaves COD and stock available", async () => {
    await cart.removeCartLines(other);
    await cart.addToCart(other, { listingId: first, quantity: 2 });
    const online = await request(other, otherAddressId);
    const before = await stock(first);
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("PAYMENT_PROVIDER", "razorpay");
    vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_fixture");
    vi.stubEnv("RAZORPAY_KEY_SECRET", "fixture");
    try {
      await expect(checkout.confirmCheckout(other, online)).rejects.toThrow(
        "Online payment is unavailable.",
      );
      expect(await stock(first)).toBe(before);
      expect(
        await db.checkoutSession.count({
          where: { idempotencyKey: online.idempotencyKey },
        }),
      ).toBe(0);
      vi.stubEnv("PAYMENT_PROVIDER", "disabled");
      const cod = await checkout.confirmCheckout(
        other,
        await request(other, otherAddressId, "CASH_ON_DELIVERY"),
      );
      expect(
        await db.payment.findUniqueOrThrow({ where: { checkoutId: cod.id } }),
      ).toMatchObject({
        provider: "MANUAL_COD",
        method: "CASH_ON_DELIVERY",
      });
      expect(await stock(first)).toBe(before + 2);
    } finally {
      vi.stubEnv("APP_ENV", "development");
      vi.stubEnv("PAYMENT_PROVIDER", "local");
      vi.stubEnv("RAZORPAY_KEY_ID", undefined);
      vi.stubEnv("RAZORPAY_KEY_SECRET", undefined);
    }
  });

  it("looks up an unconfirmed provider order by receipt without repeating the create", async () => {
    vi.stubEnv("PAYMENT_PROVIDER", "razorpay");
    vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_fixture");
    vi.stubEnv("RAZORPAY_KEY_SECRET", "fixture-key");
    const provider = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", provider);
    try {
      await cart.removeCartLines(other);
      await cart.addToCart(other, { listingId: second, quantity: 2 });
      const session = await checkout.confirmCheckout(
        other,
        await request(other, otherAddressId),
      );
      const { initializeRazorpay, paise } =
        await import("@/modules/payments/razorpay");
      provider.mockRejectedValueOnce(
        new DOMException("fixture timeout", "TimeoutError"),
      );
      await expect(initializeRazorpay(other, session.id)).rejects.toThrow(
        "did not confirm",
      );
      const attempt = await db.paymentAttempt.findFirstOrThrow({
        where: {
          payment: { checkoutId: session.id },
          failureCode: "INITIALIZATION_FAILED",
        },
      });
      provider.mockResolvedValueOnce(Response.json({ items: [] }));
      await expect(initializeRazorpay(other, session.id)).rejects.toThrow(
        "setup is unresolved",
      );
      provider.mockResolvedValueOnce(
        Response.json({
          items: [
            {
              id: "order_fixture_recovered",
              receipt: attempt.id,
              amount: paise(attempt.amount),
              currency: "INR",
            },
          ],
        }),
      );
      await expect(
        initializeRazorpay(other, session.id),
      ).resolves.toMatchObject({
        orderId: "order_fixture_recovered",
      });
      expect(provider.mock.calls.map(([, init]) => init?.method)).toEqual([
        "POST",
        "GET",
        "GET",
      ]);
      expect(String(provider.mock.calls[1][0])).toContain(
        "receipt=" + attempt.id,
      );
    } finally {
      vi.unstubAllGlobals();
      vi.stubEnv("PAYMENT_PROVIDER", "local");
    }
  }, 20_000);
});
