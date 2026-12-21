import { randomUUID } from "node:crypto";
import { beforeAll, afterAll, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import type { Actor } from "@/modules/users/repository";
import { address } from "./fixtures";
import { listingInput, productInput, storeInput } from "./trade-fixtures";

const url = process.env.TEST_DATABASE_URL;
describe.skipIf(!url)("Phase 5 PostGIS delivery and finance", () => {
  let db: PrismaClient;
  let buyer: Actor,
    seller: Actor,
    admin: Actor,
    partner: Actor,
    bystander: Actor,
    light: Actor;
  let listingId: string, addressId: string;
  let checkout: typeof import("@/modules/checkout/service");
  let cart: typeof import("@/modules/cart/service");
  let orders: typeof import("@/modules/orders/service");
  let payments: typeof import("@/modules/payments/service");
  let dispatch: typeof import("@/modules/deliveries/dispatch");
  let lifecycle: typeof import("@/modules/deliveries/lifecycle");
  let settlements: typeof import("@/modules/finance/settlements");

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
    vi.stubEnv(
      "DELIVERY_OTP_SECRET",
      "fictional-checkout-test-secret-no-production",
    );
    vi.stubEnv("SETTLEMENT_HOLD_DAYS", "0");
    ({ db } = await import("@/lib/db"));
    [checkout, cart, orders, payments, dispatch, lifecycle, settlements] =
      await Promise.all([
        import("@/modules/checkout/service"),
        import("@/modules/cart/service"),
        import("@/modules/orders/service"),
        import("@/modules/payments/service"),
        import("@/modules/deliveries/dispatch"),
        import("@/modules/deliveries/lifecycle"),
        import("@/modules/finance/settlements"),
      ]);
    const mark = randomUUID().slice(0, 8);
    const make = (role: Actor["role"], name: string) =>
      db.user.create({
        data: {
          role,
          name,
          email: `${mark}-phase5-${name}@example.test`,
          passwordHash: "local-fixture",
          ...(role === "SHOPKEEPER"
            ? { shopkeeper: { create: {} } }
            : role === "WHOLESALER"
              ? { wholesaler: { create: { onboardingCompleted: true } } }
              : role === "DELIVERY_PERSON"
                ? {
                    deliveryPerson: {
                      create: {
                        vehicleType:
                          name === "light" ? "BICYCLE" : "MINI_TRUCK",
                        verificationStatus: "VERIFIED",
                        availabilityStatus: "AVAILABLE",
                        serviceRadiusKm: 25,
                        currentLatitude: 26.44,
                        currentLongitude: 74.63,
                        locationUpdatedAt: new Date(),
                        onboardingCompleted: true,
                      },
                    },
                  }
                : {}),
        },
        select: { id: true, role: true },
      });
    [buyer, seller, admin, partner, bystander, light] = await Promise.all([
      make("SHOPKEEPER", "buyer"),
      make("WHOLESALER", "seller"),
      make("ADMIN", "admin"),
      make("DELIVERY_PERSON", "partner"),
      make("SHOPKEEPER", "bystander"),
      make("DELIVERY_PERSON", "light"),
    ]);
    const { saveAddress } = await import("@/modules/addresses/service");
    addressId = (
      await saveAddress(buyer, {
        ...address,
        latitude: "26.48",
        longitude: "74.66",
      })
    ).id;
    const store = await import("@/modules/stores/service");
    const cat = await import("@/modules/catalog/service");
    const { createListing } = await import("@/modules/store-products/service");
    const { updateProductDeliveryCost } =
      await import("@/modules/delivery-pricing/service");
    await store.verifyWholesaler(admin, seller.id);
    const site = await store.saveStore(
      seller,
      storeInput(`Delivery demo ${mark}`),
    );
    await store.reviewStore(admin, site.id, { operation: "APPROVE" });
    const category = await cat.saveCategory(admin, {
      name: `Delivery ${mark}`,
      slug: `delivery-${mark}`,
      isActive: true,
      displayOrder: 0,
    });
    const product = await cat.saveProduct(admin, {
      ...productInput(category.id, `DEL-${mark.toUpperCase()}`),
      grossWeightGrams: "10000",
      lengthCm: "20",
      widthCm: "30",
      heightCm: "40",
    });
    await updateProductDeliveryCost(admin, product.id, "35");
    listingId = (
      await createListing(seller, site.id, listingInput(product.id, 20))
    ).id;
    for (const [type, kg] of [
      ["MINI_TRUCK", "300"],
      ["BICYCLE", "15"],
    ])
      await dispatch.configureCapacity(admin, {
        vehicleType: type,
        maximumWeightKg: kg,
        maximumVolumeCm3: "1000000",
        active: true,
      });
    await dispatch.savePayoutPolicy(admin, {
      name: `Fixture ${mark}`,
      vehicleType: "MINI_TRUCK",
      basePayout: "40",
      pickupDistanceRate: "0",
      deliveryDistanceRate: "0",
      weightRate: "0",
      minimumPayout: "0",
      maximumPayout: "100",
      active: true,
    });
  }, 30_000);
  afterAll(async () => {
    vi.unstubAllEnvs();
    await db?.$disconnect();
  });

  async function makeDelivery(method = "ONLINE") {
    await cart.addToCart(buyer, { listingId, quantity: 2 });
    const quote = await checkout.quoteCheckout(buyer, addressId);
    const row = await checkout.confirmCheckout(buyer, {
      addressId,
      method,
      quoteHash: quote.quoteHash,
      idempotencyKey: randomUUID(),
    });
    if (method === "ONLINE")
      await payments.simulatePayment(buyer, row.id, "success");
    const order = (await checkout.getCheckout(buyer, row.id))
      .orderByCheckout[0];
    for (const expectedStatus of ["PLACED", "ACCEPTED", "PROCESSING", "PACKED"])
      await orders.updateOrder(seller, order.id, {
        action: "advance",
        expectedStatus,
      });
    return {
      order,
      delivery: await db.delivery.findUniqueOrThrow({
        where: { orderId: order.id },
      }),
      checkoutId: row.id,
    };
  }

  async function assign(id: string) {
    await db.deliveryPersonProfile.update({
      where: { userId: partner.id },
      data: { locationUpdatedAt: new Date() },
    });
    const offer = await dispatch.offerDelivery(id, admin, partner.id);
    expect(offer).toBeTruthy();
    await Promise.all([
      lifecycleIssueCannotRead(id),
      dispatch.respondToOffer(partner, offer, "accept"),
      dispatch.respondToOffer(partner, offer, "accept"),
    ]);
  }
  async function lifecycleIssueCannotRead(id: string) {
    await expect(
      lifecycle.operateDelivery(bystander, id, {
        action: "report",
        issueType: "OTHER",
        description: "Unrelated order",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  }
  async function pickedUp(id: string) {
    await lifecycle.operateDelivery(partner, id, {
      action: "advance",
      expected: "ASSIGNED",
    });
    await lifecycle.operateDelivery(partner, id, {
      action: "advance",
      expected: "EN_ROUTE_TO_PICKUP",
      reason: "Fictional GPS exception",
    });
    const { code } = await lifecycle.issueCode(seller, id, "PICKUP");
    const wrong = code === "000000" ? "000001" : "000000";
    await expect(
      lifecycle.verifyCode(partner, id, { code: wrong, type: "PICKUP" }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(
      (
        await db.deliveryVerification.findFirstOrThrow({
          where: { deliveryId: id, verificationType: "PICKUP" },
        })
      ).attemptCount,
    ).toBe(1);
    await Promise.all([
      lifecycle.verifyCode(partner, id, { code, type: "PICKUP" }),
      lifecycle.verifyCode(partner, id, { code, type: "PICKUP" }),
    ]);
  }

  it("filters undersized vehicles and completes pickup, delivery, earnings and settlement exactly once", async () => {
    const { delivery, order, checkoutId } = await makeDelivery();
    const held = await db.storeProduct.findUniqueOrThrow({
      where: { id: listingId },
    });
    expect([
      held.availableStock,
      held.reservedStock,
      held.sellableStock,
    ]).toEqual([20, 2, 18]);
    expect(delivery.totalWeightGrams?.toString()).toBe("20000");
    expect(delivery.totalVolumeCm3?.toString()).toBe("48000");
    expect(await dispatch.candidates(db, delivery, light.id)).toEqual([]);
    await assign(delivery.id);
    await expect(
      lifecycle.issueCode(partner, delivery.id, "PICKUP"),
    ).rejects.toThrow("This area is unavailable");
    await pickedUp(delivery.id);
    if (process.env.TEST_LOCAL_STORAGE === "1") {
      const sharp = (await import("sharp")).default;
      const { uploadDeliveryProof, readDeliveryProof } =
        await import("@/modules/deliveries/proofs");
      const png = await sharp({
        create: { width: 48, height: 48, channels: 3, background: "#25843f" },
      })
        .png()
        .toBuffer();
      await uploadDeliveryProof(
        partner,
        delivery.id,
        "PICKUP_PHOTO",
        new File([Uint8Array.from(png)], "fixture.png", { type: "image/png" }),
        "Fictional proof",
      );
      const proof = await db.deliveryProof.findFirstOrThrow({
        where: { deliveryId: delivery.id, proofType: "PICKUP_PHOTO" },
      });
      await expect(
        readDeliveryProof(bystander, proof.id),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
      const image = await readDeliveryProof(seller, proof.id);
      expect(image.ok).toBe(true);
      await image.arrayBuffer();
    }
    const stock = await db.storeProduct.findUniqueOrThrow({
      where: { id: listingId },
    });
    expect([
      stock.availableStock,
      stock.reservedStock,
      stock.sellableStock,
    ]).toEqual([18, 0, 18]);
    await lifecycle.operateDelivery(partner, delivery.id, {
      action: "advance",
      expected: "PICKED_UP",
    });
    await lifecycle.operateDelivery(partner, delivery.id, {
      action: "advance",
      expected: "OUT_FOR_DELIVERY",
      reason: "Fictional GPS exception",
    });
    const { code } = await lifecycle.issueCode(buyer, delivery.id, "DROPOFF");
    await Promise.all([
      lifecycle.verifyCode(partner, delivery.id, { type: "DROPOFF", code }),
      lifecycle.verifyCode(partner, delivery.id, { type: "DROPOFF", code }),
    ]);
    expect((await checkout.getCheckout(buyer, checkoutId)).status).toBe(
      "COMPLETED",
    );
    expect(
      (
        await db.deliveryEarning.findUniqueOrThrow({
          where: { deliveryId: delivery.id },
        })
      ).netAmount.toFixed(2),
    ).toBe("40.00");
    expect(
      (
        await db.sellerPayable.findUniqueOrThrow({
          where: { orderId: order.id },
        })
      ).netPayableAmount.toFixed(2),
    ).toBe("900.00");
    const input = { recipientId: partner.id, idempotencyKey: randomUUID() };
    const ids = await Promise.all([
      settlements.createSettlement(admin, input),
      settlements.createSettlement(admin, input),
    ]);
    expect(ids[0]).toBe(ids[1]);
    await settlements.simulateSettlement(admin, ids[0], "failure");
    await Promise.all([
      settlements.simulateSettlement(admin, ids[0], "success"),
      settlements.simulateSettlement(admin, ids[0], "success"),
    ]);
    expect(
      await db.ledgerTransaction.count({
        where: { referenceId: ids[0], eventType: "SETTLEMENT_COMPLETED" },
      }),
    ).toBe(1);
    expect(await settlements.reconcileLedger()).toEqual([]);
  }, 30_000);

  it("returns only inspected sellable stock and records a single refund obligation", async () => {
    const { delivery, order } = await makeDelivery();
    await assign(delivery.id);
    await pickedUp(delivery.id);
    await lifecycle.operateDelivery(partner, delivery.id, {
      action: "report",
      issueType: "CUSTOMER_UNAVAILABLE",
      description: "The fixture customer could not receive the order.",
    });
    await lifecycle.operateDelivery(admin, delivery.id, {
      action: "return",
      reason: "Return all packages for inspection",
    });
    await lifecycle.operateDelivery(partner, delivery.id, {
      action: "advance",
      expected: "RETURN_REQUIRED",
    });
    const item = await db.orderItem.findFirstOrThrow({
      where: { orderId: order.id },
    });
    await expect(
      lifecycle.issueCode(seller, delivery.id, "RETURN", [
        { itemId: item.id, sellable: 1, damaged: 0, missing: 0 },
      ]),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    const { code } = await lifecycle.issueCode(seller, delivery.id, "RETURN", [
      { itemId: item.id, sellable: 1, damaged: 1, missing: 0 },
    ]);
    await Promise.all([
      lifecycle.verifyCode(partner, delivery.id, { type: "RETURN", code }),
      lifecycle.verifyCode(partner, delivery.id, { type: "RETURN", code }),
    ]);
    expect(
      (await db.storeProduct.findUniqueOrThrow({ where: { id: listingId } }))
        .availableStock,
    ).toBe(17);
    expect(await db.refund.count({ where: { orderId: order.id } })).toBe(1);
    expect(
      await db.deliveryEarning.count({ where: { deliveryId: delivery.id } }),
    ).toBe(0);
    expect(await settlements.reconcileLedger()).toEqual([]);
  }, 30_000);

  it("collects immutable COD amounts and records remittance separately", async () => {
    const { delivery, order, checkoutId } =
      await makeDelivery("CASH_ON_DELIVERY");
    await assign(delivery.id);
    await pickedUp(delivery.id);
    await lifecycle.operateDelivery(partner, delivery.id, {
      action: "advance",
      expected: "PICKED_UP",
    });
    await lifecycle.operateDelivery(partner, delivery.id, {
      action: "advance",
      expected: "OUT_FOR_DELIVERY",
      reason: "Fictional GPS exception",
    });
    const { code } = await lifecycle.issueCode(buyer, delivery.id, "DROPOFF");
    await expect(
      lifecycle.verifyCode(partner, delivery.id, { type: "DROPOFF", code }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(
      await db.cashCollection.findUnique({
        where: { deliveryId: delivery.id },
      }),
    ).toBeNull();
    expect(
      (await db.order.findUniqueOrThrow({ where: { id: order.id } }))
        .paymentStatus,
    ).toBe("PENDING");

    // Turning off COD for new checkouts must not block an existing shipment.
    vi.stubEnv("ENABLE_CASH_ON_DELIVERY", "false");
    const collect = () =>
      lifecycle.verifyCode(partner, delivery.id, {
        type: "DROPOFF",
        code,
        cashConfirmed: true,
      });
    try {
      await Promise.all([collect(), collect()]);
    } finally {
      vi.stubEnv("ENABLE_CASH_ON_DELIVERY", "true");
    }
    const paid = await db.payment.findUniqueOrThrow({ where: { checkoutId } });
    expect(paid.status).toBe("CAPTURED");
    expect(paid.capturedAmount.eq(order.totalAmount)).toBe(true);
    expect(
      (await db.order.findUniqueOrThrow({ where: { id: order.id } }))
        .paymentStatus,
    ).toBe("CAPTURED");
    expect(
      await db.ledgerTransaction.count({
        where: { referenceId: delivery.id, eventType: "COD_COLLECTED" },
      }),
    ).toBe(1);

    const first = await lifecycle.listDeliveries(partner, "DELIVERED", {
      skip: 0,
      take: 1,
    });
    const second = await lifecycle.listDeliveries(partner, "DELIVERED", {
      skip: 1,
      take: 1,
    });
    expect(first).toHaveLength(1);
    expect(second).toHaveLength(1);
    expect(first[0].id).not.toBe(second[0].id);
    expect(
      await lifecycle.listDeliveries(bystander, "DELIVERED", {
        skip: 0,
        take: 1,
      }),
    ).toEqual([]);
    const cash = await db.cashCollection.findUniqueOrThrow({
      where: { deliveryId: delivery.id },
    });
    expect(cash.amount.eq(order.totalAmount)).toBe(true);
    await expect(
      settlements.createSettlement(admin, {
        recipientId: partner.id,
        idempotencyKey: randomUUID(),
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    const { remitCash } = await import("@/modules/finance/reporting");
    await Promise.all([remitCash(admin, cash.id), remitCash(admin, cash.id)]);
    expect(
      await db.ledgerTransaction.count({
        where: { referenceId: cash.id, eventType: "COD_REMITTED" },
      }),
    ).toBe(1);
    expect(
      await settlements.createSettlement(admin, {
        recipientId: partner.id,
        idempotencyKey: randomUUID(),
      }),
    ).toBeTruthy();
  }, 30_000);
  it("rejects unbalanced database postings and uses append-only expense reversals", async () => {
    const row = await db.delivery.findFirstOrThrow({
      where: { shopkeeperId: buyer.id, status: "DELIVERED" },
    });
    const { recordDeliveryExpense, reverseDeliveryExpense } =
      await import("@/modules/finance/adjustments");
    const adjustment = {
      amount: "12.50",
      idempotencyKey: randomUUID(),
      description: "Fictional handling expense",
    };
    await Promise.all([
      recordDeliveryExpense(admin, row.id, adjustment),
      recordDeliveryExpense(admin, row.id, adjustment),
    ]);
    const event = await db.ledgerTransaction.findUniqueOrThrow({
      where: {
        idempotencyKey: `DELIVERY_EXPENSE_ADJUSTMENT:${row.id}:${adjustment.idempotencyKey}`,
      },
    });
    await reverseDeliveryExpense(
      admin,
      event.id,
      "Reverse fixture handling estimate",
    );
    await expect(
      db.ledgerTransaction.update({
        where: { id: event.id },
        data: { description: "edited" },
      }),
    ).rejects.toThrow();
    const unbalancedKey = randomUUID();
    await expect(
      db.$transaction(async (tx) => {
        const account = await tx.ledgerAccount.findFirstOrThrow();
        await tx.ledgerTransaction.create({
          data: {
            referenceType: "Delivery",
            referenceId: row.id,
            eventType: "INVALID_FIXTURE",
            idempotencyKey: unbalancedKey,
            description: "invalid test posting",
            ledgerEntryByTransaction: {
              create: { accountId: account.id, debitAmount: "5" },
            },
          },
        });
      }),
    ).rejects.toThrow();
    expect(
      await db.ledgerTransaction.findUnique({
        where: { idempotencyKey: unbalancedKey },
      }),
    ).toBeNull();
    expect(await settlements.reconcileLedger()).toEqual([]);
  }, 20_000);

  it("expires offers and prevents two admins from reserving the same courier at once", async () => {
    const first = await makeDelivery();
    const second = await makeDelivery();
    const otherAdmin = await db.user.create({
      data: {
        role: "ADMIN",
        name: "Second fixture administrator",
        email: `${randomUUID()}@example.test`,
        passwordHash: "fixture-only",
      },
      select: { id: true, role: true },
    });
    await db.deliveryPersonProfile.update({
      where: { userId: partner.id },
      data: { locationUpdatedAt: new Date() },
    });
    const results = await Promise.allSettled([
      dispatch.offerDelivery(first.delivery.id, admin, partner.id),
      dispatch.offerDelivery(second.delivery.id, otherAdmin, partner.id),
    ]);
    const fulfilled = results.filter((result) => result.status === "fulfilled");
    expect(fulfilled).toHaveLength(1);
    const id = fulfilled[0].value!;
    await db.deliveryAssignment.update({
      where: { id },
      data: { expiresAt: new Date(0) },
    });
    await expect(
      dispatch.respondToOffer(partner, id, "accept"),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    const jobs = await dispatch.dispatchJobs();
    expect(jobs.expiredOffers).toBeGreaterThan(0);
    expect(
      (await db.deliveryAssignment.findUniqueOrThrow({ where: { id } })).status,
    ).toBe("EXPIRED");
  }, 30_000);

  it.skipIf(process.env.TEST_LOCAL_STORAGE !== "1")(
    "scopes fictional verification images and audits admin review",
    async () => {
      const sharp = (await import("sharp")).default;
      const {
        submitDocument,
        readDocument,
        requestVerification,
        reviewPartner,
      } = await import("@/modules/deliveries/partners");
      const png = await sharp({
        create: { width: 48, height: 48, channels: 3, background: "#16405e" },
      })
        .png()
        .toBuffer();
      const file = new File([Uint8Array.from(png)], "fictional.png", {
        type: "image/png",
      });
      for (const document of ["identity", "profile", "vehicle"])
        await submitDocument(light, document, file);
      const asset = await db.tradeImage.findFirstOrThrow({
        where: { kind: "delivery-document-identity", resourceId: light.id },
      });
      const another = await db.deliveryPersonProfile.findUniqueOrThrow({
        where: { userId: partner.id },
      });
      await expect(
        readDocument({ id: another.userId, role: "DELIVERY_PERSON" }, asset.id),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
      const bytes = await readDocument(admin, asset.id);
      expect(bytes.ok).toBe(true);
      await bytes.arrayBuffer();
      expect(
        await db.auditLog.count({
          where: {
            actorId: admin.id,
            action: "DELIVERY_DOCUMENT_ACCESSED",
            entityId: asset.id,
          },
        }),
      ).toBe(1);
      await requestVerification(light);
      await reviewPartner(admin, { partnerId: light.id, decision: "VERIFIED" });
      expect(
        (
          await db.deliveryPersonProfile.findUniqueOrThrow({
            where: { userId: light.id },
          })
        ).verificationStatus,
      ).toBe("VERIFIED");
    },
    30_000,
  );
  it("limits reviews to completed purchases and moderates publication", async () => {
    const { saveReview, publishedReviews, moderateReview, reportReview } =
      await import("@/modules/reviews/service");
    const existing = await db.order.findFirstOrThrow({
      where: { shopkeeperId: buyer.id, status: "DELIVERED" },
      select: { id: true, storeId: true },
    });
    const input = {
      orderId: existing.id,
      kind: "STORE",
      subjectId: existing.storeId,
      rating: 4,
      comment: "Fictional order was packed carefully.",
    };
    await expect(saveReview(bystander, input)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    const review = await saveReview(buyer, input);
    expect((await saveReview(buyer, input)).id).toBe(review.id);
    const current = await db.purchaseReview.findUniqueOrThrow({
      where: { id: review.id },
    });
    expect((await publishedReviews("STORE", existing.storeId)).count).toBe(0);
    await moderateReview(admin, review.id, {
      status: "PUBLISHED",
      revision: current.updatedAt.toISOString(),
      reason: "Approved fictional fixture.",
    });
    expect((await publishedReviews("STORE", existing.storeId)).average).toBe(4);
    await Promise.all([
      reportReview(bystander, review.id, "Check the fictional comment."),
      reportReview(bystander, review.id, "Check the fictional comment."),
    ]);
    expect(
      await db.purchaseReviewReport.count({ where: { reviewId: review.id } }),
    ).toBe(1);
    await saveReview(buyer, { ...input, rating: 5 });
    expect((await publishedReviews("STORE", existing.storeId)).count).toBe(0);
  }, 20_000);
});
