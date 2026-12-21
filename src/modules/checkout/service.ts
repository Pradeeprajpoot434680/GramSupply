import { assertCommerceWritable } from "@/modules/operations/maintenance";
import { retryTransaction } from "@/lib/transaction";
import {
  paymentProvider,
  paymentSimulation,
  razorpayCheckoutEnabled,
} from "@/config/environment";
import { rateLimit } from "@/lib/rate-limit";
import { postOrderFunding } from "@/modules/finance/ledger";
import { createHash, randomUUID } from "node:crypto";
import {
  Prisma,
  type CheckoutStatus,
  type PaymentStatus,
} from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { conflict, idSchema, missing } from "@/lib/trade";
import { validateCart } from "@/modules/cart/service";
import { moveReserved } from "@/modules/inventory/service";
import { notify } from "@/modules/notifications/service";
import { assertRole } from "@/modules/users/policy";
import { withActor, type Actor } from "@/modules/users/repository";

export const hash = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
export const reference = (prefix: string) =>
  `${prefix}-${randomUUID().replaceAll("-", "").toUpperCase()}`;
export const codEnabled = () => process.env.ENABLE_CASH_ON_DELIVERY === "true";
export const simulatorEnabled = paymentSimulation;
export const onlineCheckoutEnabled = () =>
  simulatorEnabled() || razorpayCheckoutEnabled();
const methodSchema = z.enum(["ONLINE", "CASH_ON_DELIVERY"]);
const confirmSchema = z
  .object({
    addressId: idSchema,
    method: methodSchema,
    quoteHash: z.string().regex(/^[a-f0-9]{64}$/),
    idempotencyKey: idSchema,
  })
  .strict();
type Tx = Prisma.TransactionClient;
const zero = new Prisma.Decimal(0);
const includedTax = (amount: Prisma.Decimal, rate: Prisma.Decimal | null) =>
  rate ? amount.mul(rate).div(rate.plus(100)).toDecimalPlaces(2) : zero;

export async function quoteCheckout(
  actor: Actor,
  addressId: unknown,
  tx: Tx = db,
) {
  assertRole(actor.role, ["SHOPKEEPER"]);
  const [address, profile] = await Promise.all([
    tx.address.findFirst({
      where: { id: idSchema.parse(addressId), userId: actor.id },
      omit: { userId: true, createdAt: true, updatedAt: true, isDefault: true },
    }),
    tx.shopkeeperProfile.findUniqueOrThrow({ where: { userId: actor.id } }),
  ]);
  if (!address) missing("Delivery address");
  const { latitude, longitude } = address;
  if (latitude === null || longitude === null)
    conflict("Set the delivery address pin before checkout.");
  const addressSnapshot = address;
  const cart = await validateCart(actor, tx, {
    latitude,
    longitude,
    radius: profile.preferredSearchRadiusKm,
  });
  const groups = cart.groups.map((group) => {
    const items = group.items.map((item) => ({
      ...item,
      taxAmount: includedTax(
        item.pricing.products,
        item.listing.product.taxRate,
      ),
    }));
    return {
      ...group,
      items,
      taxAmount: items.reduce((sum, item) => sum.plus(item.taxAmount), zero),
    };
  });
  const quoteHash = hash([
    addressSnapshot,
    groups.map((group) => [
      group.store.id,
      group.store.minimumOrderAmount,
      group.items.map((item) => [
        item.id,
        item.quantity,
        item.listing.sellingPrice,
        item.listing.deliveryCost,
        item.taxAmount,
      ]),
    ]),
  ]);
  return {
    ...cart,
    groups,
    addressSnapshot,
    quoteHash,
    taxAmount: groups.reduce((sum, group) => sum.plus(group.taxAmount), zero),
  };
}

async function lockStock(tx: Tx, storeIds: string[], listingIds: string[]) {
  if (storeIds.length)
    await tx.$queryRaw`SELECT id FROM "Store" WHERE id IN (${Prisma.join(storeIds.map((id) => Prisma.sql`${id}::uuid`))}) ORDER BY id FOR UPDATE`;
  if (listingIds.length)
    await tx.$queryRaw`SELECT id FROM "StoreProduct" WHERE id IN (${Prisma.join(listingIds.map((id) => Prisma.sql`${id}::uuid`))}) ORDER BY id FOR UPDATE`;
}

export async function confirmCheckout(actor: Actor, input: unknown) {
  assertRole(actor.role, ["SHOPKEEPER"]);
  const { addressId, method, quoteHash, idempotencyKey } =
    confirmSchema.parse(input);
  await rateLimit("checkout.confirm", actor.id, 30, 600);
  const requestHash = hash([addressId, method, quoteHash]);
  return withActor(
    actor,
    async (tx) => {
      const existing = await tx.checkoutSession.findUnique({
        where: { userId_idempotencyKey: { userId: actor.id, idempotencyKey } },
      });
      if (existing) {
        if (existing.requestHash !== requestHash)
          conflict(
            "This checkout key was already used with different details.",
          );
        return existing;
      }
      await assertCommerceWritable(tx);
      if (method === "CASH_ON_DELIVERY" && !codEnabled())
        conflict("Cash on delivery is unavailable.");
      if (method === "ONLINE" && !onlineCheckoutEnabled())
        conflict("Online payment is unavailable.");
      const provider =
        method === "CASH_ON_DELIVERY"
          ? "MANUAL_COD"
          : paymentProvider() === "razorpay"
            ? "RAZORPAY"
            : "LOCAL_SIMULATOR";
      const pending = await tx.checkoutSession.findFirst({
        where: {
          userId: actor.id,
          status: { in: ["PENDING_PAYMENT", "PAYMENT_FAILED"] },
          expiresAt: { gt: new Date() },
        },
      });
      if (pending)
        conflict(
          "Resume or cancel your existing checkout before starting another.",
        );
      const lines = await tx.cartItem.findMany({
        where: { cart: { userId: actor.id } },
        select: {
          storeProductId: true,
          storeProduct: { select: { storeId: true } },
        },
      });
      await lockStock(
        tx,
        [...new Set(lines.map((line) => line.storeProduct.storeId))],
        lines.map((line) => line.storeProductId),
      );
      const quote = await quoteCheckout(actor, addressId, tx);
      if (quote.quoteHash !== quoteHash)
        conflict("Your checkout changed. Review the updated quote.");
      if (!quote.ready)
        conflict(
          "Resolve the stock, delivery, or store minimum issues before checking out.",
        );
      if (quote.pricing.total.gte("100000000000000"))
        conflict("This checkout exceeds the supported order value.");
      const requestedMinutes = Number(
        process.env.CHECKOUT_RESERVATION_MINUTES ?? 15,
      );
      const minutes =
        Number.isInteger(requestedMinutes) &&
        requestedMinutes >= 1 &&
        requestedMinutes <= 60
          ? requestedMinutes
          : 15;
      const expiresAt = new Date(Date.now() + minutes * 60 * 1000);
      const checkout = await tx.checkoutSession.create({
        data: {
          checkoutNumber: reference("GS-C"),
          userId: actor.id,
          addressId,
          addressSnapshot: quote.addressSnapshot,
          paymentMethod: method,
          quoteHash,
          requestHash,
          idempotencyKey,
          expiresAt,
          productSubtotal: quote.pricing.products,
          deliverySubtotal: quote.pricing.shipping,
          taxAmount: quote.taxAmount,
          totalAmount: quote.pricing.total,
        },
      });
      const payment = await tx.payment.create({
        data: {
          checkoutId: checkout.id,
          userId: actor.id,
          amount: checkout.totalAmount,
          method,
          provider,
          status: "PENDING",
        },
      });
      for (const group of quote.groups) {
        const store = await tx.store.findUniqueOrThrow({
          where: { id: group.store.id },
          select: {
            id: true,
            ownerId: true,
            name: true,
            contactName: true,
            contactPhone: true,
            contactEmail: true,
            addressLine1: true,
            latitude: true,
            longitude: true,
            landmark: true,
            addressLine2: true,
            village: true,
            city: true,
            district: true,
            state: true,
            postalCode: true,
            country: true,
            gstNumber: true,
          },
        });
        const order = await tx.order.create({
          data: {
            orderNumber: reference("GS-O"),
            checkoutId: checkout.id,
            shopkeeperId: actor.id,
            storeId: store.id,
            wholesalerId: store.ownerId,
            sellerSnapshot: store,
            deliveryAddressSnapshot: quote.addressSnapshot,
            productSubtotal: group.pricing.products,
            deliverySubtotal: group.pricing.shipping,
            taxAmount: group.taxAmount,
            totalAmount: group.pricing.total,
          },
        });
        await tx.orderStatusHistory.create({
          data: {
            orderId: order.id,
            newStatus: "PENDING_PAYMENT",
            changedById: actor.id,
            actorType: actor.role,
          },
        });
        for (const item of group.items) {
          const { product } = item.listing;
          const orderItem = await tx.orderItem.create({
            data: {
              orderId: order.id,
              storeProductId: item.listing.id,
              masterProductId: product.id,
              cartItemId: item.id,
              productName: product.name,
              productSku: product.sku,
              brandName: product.brand?.name,
              productImageUrl: product.images[0]?.imageUrl,
              packagingType: product.packagingType,
              baseUnit: product.baseUnit,
              unitQuantity: product.unitQuantity,
              unitsPerPackage: product.unitsPerPackage,
              netWeightGrams: product.netWeightGrams,
              grossWeightGrams: product.grossWeightGrams,
              lengthCm: product.lengthCm,
              widthCm: product.widthCm,
              heightCm: product.heightCm,
              hsnCode: product.hsnCode,
              taxRate: product.taxRate,
              quantity: item.quantity,
              unitSellingPrice: item.listing.sellingPrice,
              unitDeliveryCost: item.listing.deliveryCost,
              productSubtotal: item.pricing.products,
              deliverySubtotal: item.pricing.shipping,
              taxAmount: item.taxAmount,
              totalAmount: item.pricing.total,
            },
          });
          await moveReserved(
            tx,
            item.listing.id,
            item.quantity,
            actor.id,
            checkout.id,
          );
          await tx.inventoryReservation.create({
            data: {
              checkoutId: checkout.id,
              orderId: order.id,
              orderItemId: orderItem.id,
              storeProductId: item.listing.id,
              quantity: item.quantity,
              expiresAt,
            },
          });
        }
      }
      if (provider === "MANUAL_COD" || checkout.totalAmount.isZero()) {
        await placeCheckout(
          tx,
          checkout.id,
          provider === "MANUAL_COD" ? "PENDING" : "CAPTURED",
        );
      } else {
        await notify(
          tx,
          actor.id,
          "CHECKOUT_PENDING",
          "Checkout awaiting payment",
          checkout.checkoutNumber,
          "CheckoutSession",
          checkout.id,
        );
        if (payment.provider === "LOCAL_SIMULATOR")
          await tx.paymentAttempt.create({
            data: {
              paymentId: payment.id,
              provider,
              amount: payment.amount,
              currency: payment.currency,
              status: "PENDING",
              providerOrderId: reference("SIM"),
            },
          });
      }
      return tx.checkoutSession.findUniqueOrThrow({
        where: { id: checkout.id },
      });
    },
    { retryDatabaseConflicts: true },
  );
}

export async function lockCheckout(tx: Tx, checkoutId: string) {
  await tx.$queryRaw`SELECT id FROM "CheckoutSession" WHERE id=${checkoutId}::uuid FOR UPDATE`;
  return (
    (await tx.checkoutSession.findUnique({
      where: { id: checkoutId },
      include: { paymentByCheckout: true },
    })) ?? missing("Checkout")
  );
}

export async function releaseReservations(
  tx: Tx,
  userId: string,
  filter: { checkoutId: string; orderId?: string },
  expired = false,
) {
  const rows = await tx.inventoryReservation.findMany({
    where: { ...filter, status: { in: ["HELD", "CONFIRMED"] } },
    include: { order: { select: { storeId: true } } },
  });
  await lockStock(
    tx,
    [...new Set(rows.map((row) => row.order.storeId))],
    [...new Set(rows.map((row) => row.storeProductId))],
  );
  for (const row of rows) {
    await moveReserved(
      tx,
      row.storeProductId,
      -row.quantity,
      userId,
      row.checkoutId,
      expired,
    );
    await tx.inventoryReservation.update({
      where: { id: row.id },
      data: {
        status: expired ? "EXPIRED" : "RELEASED",
        releasedAt: new Date(),
      },
    });
  }
}

export async function placeCheckout(
  tx: Tx,
  checkoutId: string,
  status: "PENDING" | "CAPTURED",
) {
  const checkout = await tx.checkoutSession.findUniqueOrThrow({
    where: { id: checkoutId },
    include: {
      paymentByCheckout: true,
      orderByCheckout: {
        include: { orderItemByOrder: true, inventoryReservationByOrder: true },
      },
    },
  });
  if (
    checkout.status !== "PENDING_PAYMENT" ||
    !checkout.orderByCheckout.length ||
    checkout.orderByCheckout.some(
      (order) =>
        order.status !== "PENDING_PAYMENT" ||
        !order.orderItemByOrder.length ||
        order.inventoryReservationByOrder.length !==
          order.orderItemByOrder.length ||
        order.inventoryReservationByOrder.some(
          (row) => row.status !== "HELD" || row.expiresAt <= new Date(),
        ),
    )
  )
    conflict("This checkout no longer has valid stock reservations.");
  const payment = checkout.paymentByCheckout[0];
  await tx.payment.update({
    where: { id: payment.id },
    data: {
      status,
      capturedAmount: status === "CAPTURED" ? payment.amount : zero,
    },
  });
  for (const order of checkout.orderByCheckout) {
    await tx.order.update({
      where: { id: order.id },
      data: { status: "PLACED", paymentStatus: status },
    });
    await tx.orderStatusHistory.create({
      data: {
        orderId: order.id,
        previousStatus: "PENDING_PAYMENT",
        newStatus: "PLACED",
        actorType: "SYSTEM",
      },
    });
    await tx.paymentAllocation.create({
      data: {
        paymentId: payment.id,
        orderId: order.id,
        productAmount: order.productSubtotal,
        deliveryAmount: order.deliverySubtotal,
        allocatedAmount: order.totalAmount,
      },
    });
    await postOrderFunding(tx, order, payment.method === "CASH_ON_DELIVERY");
    const receipt = {
      orderId: order.id,
      sellerSnapshot: order.sellerSnapshot as Prisma.InputJsonValue,
      buyerSnapshot: order.deliveryAddressSnapshot as Prisma.InputJsonValue,
      productSubtotal: order.productSubtotal,
      deliverySubtotal: order.deliverySubtotal,
      taxAmount: order.taxAmount,
      totalAmount: order.totalAmount,
      currency: order.currency,
    };
    await tx.invoice.createMany({
      data: [
        {
          ...receipt,
          documentType: "ORDER_RECEIPT",
          invoiceNumber: reference("GS-R"),
        },
        ...(status === "CAPTURED"
          ? [
              {
                ...receipt,
                documentType: "PAYMENT_RECEIPT",
                invoiceNumber: reference("GS-P"),
              },
            ]
          : []),
      ],
    });
    for (const item of order.orderItemByOrder) {
      if (!item.cartItemId) continue;
      const line = await tx.cartItem.findFirst({
        where: {
          id: item.cartItemId,
          cart: { userId: checkout.userId },
          storeProductId: item.storeProductId,
        },
      });
      if (!line) continue;
      if (line.quantity <= item.quantity)
        await tx.cartItem.delete({ where: { id: line.id } });
      else
        await tx.cartItem.update({
          where: { id: line.id },
          data: { quantity: { decrement: item.quantity } },
        });
    }
    await notify(
      tx,
      order.wholesalerId,
      "ORDER_PLACED",
      "New store order",
      order.orderNumber,
      "Order",
      order.id,
    );
    await notify(
      tx,
      checkout.userId,
      "ORDER_PLACED",
      "Order placed",
      order.orderNumber,
      "Order",
      order.id,
    );
  }
  await tx.inventoryReservation.updateMany({
    where: { checkoutId, status: "HELD" },
    data: { status: "CONFIRMED", confirmedAt: new Date() },
  });
  await tx.checkoutSession.update({
    where: { id: checkoutId },
    data: { status: "CONFIRMED", completedAt: new Date() },
  });
  if (status === "CAPTURED")
    await notify(
      tx,
      checkout.userId,
      "PAYMENT_CAPTURED",
      "Payment successful",
      checkout.checkoutNumber,
      "CheckoutSession",
      checkoutId,
    );
}

export async function endPendingCheckout(
  tx: Tx,
  checkoutId: string,
  userId: string,
  status: Extract<CheckoutStatus, "CANCELLED" | "EXPIRED" | "PAYMENT_FAILED">,
) {
  const paymentStatus: PaymentStatus =
    status === "PAYMENT_FAILED" ? "FAILED" : status;
  await releaseReservations(tx, userId, { checkoutId }, status === "EXPIRED");
  await tx.checkoutSession.update({
    where: { id: checkoutId },
    data: { status },
  });
  await tx.payment.update({
    where: { checkoutId },
    data: { status: paymentStatus },
  });
  if (status !== "PAYMENT_FAILED")
    await tx.paymentAttempt.updateMany({
      where: {
        payment: { checkoutId },
        status: { in: ["CREATED", "PENDING", "AUTHORIZED"] },
      },
      data: { status: paymentStatus },
    });
  const orders = await tx.order.findMany({
    where: { checkoutId, status: "PENDING_PAYMENT" },
  });
  for (const order of orders) {
    await tx.order.update({
      where: { id: order.id },
      data: {
        paymentStatus,
        ...(status === "PAYMENT_FAILED"
          ? {}
          : { status: "CANCELLED", cancelledAt: new Date() }),
      },
    });
    if (status !== "PAYMENT_FAILED")
      await tx.orderStatusHistory.create({
        data: {
          orderId: order.id,
          previousStatus: order.status,
          newStatus: "CANCELLED",
          actorType: "SYSTEM",
          reason: status,
        },
      });
  }
  await notify(
    tx,
    userId,
    status,
    status === "PAYMENT_FAILED"
      ? "Payment failed"
      : status === "EXPIRED"
        ? "Checkout expired"
        : "Checkout cancelled",
    "Review your checkout for details.",
    "CheckoutSession",
    checkoutId,
  );
}

export function cancelCheckout(actor: Actor, id: unknown) {
  assertRole(actor.role, ["SHOPKEEPER"]);
  const checkoutId = idSchema.parse(id);
  return withActor(actor, async (tx) => {
    const checkout = await lockCheckout(tx, checkoutId);
    if (checkout.userId !== actor.id) missing("Checkout");
    if (checkout.status === "CANCELLED") return;
    if (
      checkout.status !== "PENDING_PAYMENT" &&
      checkout.status !== "PAYMENT_FAILED"
    )
      conflict("This checkout cannot be cancelled.");
    await endPendingCheckout(tx, checkoutId, actor.id, "CANCELLED");
  });
}

export async function expireCheckouts() {
  const rows = await db.checkoutSession.findMany({
    where: {
      status: { in: ["PENDING_PAYMENT", "PAYMENT_FAILED"] },
      expiresAt: { lte: new Date() },
    },
    select: { id: true },
    take: 100,
    orderBy: { expiresAt: "asc" },
  });
  let expired = 0;
  for (const { id } of rows) {
    expired += await retryTransaction(async (tx) => {
      const checkout = await lockCheckout(tx, id);
      if (
        (checkout.status !== "PENDING_PAYMENT" &&
          checkout.status !== "PAYMENT_FAILED") ||
        checkout.expiresAt > new Date()
      )
        return 0;
      await endPendingCheckout(tx, id, checkout.userId, "EXPIRED");
      return 1;
    });
  }
  return { expired };
}

export async function reholdCheckout(
  tx: Tx,
  checkout: Awaited<ReturnType<typeof lockCheckout>>,
) {
  if (checkout.expiresAt <= new Date() || !checkout.addressId)
    conflict("Start a new checkout to pay for this order.");
  const rows = await tx.inventoryReservation.findMany({
    where: { checkoutId: checkout.id },
    include: { order: { select: { storeId: true } } },
  });
  await lockStock(
    tx,
    [...new Set(rows.map((row) => row.order.storeId))],
    [...new Set(rows.map((row) => row.storeProductId))],
  );
  const quote = await quoteCheckout(
    { id: checkout.userId, role: "SHOPKEEPER" },
    checkout.addressId,
    tx,
  );
  if (!quote.ready || quote.quoteHash !== checkout.quoteHash)
    conflict("Your cart or availability changed. Start a new checkout.");
  for (const row of rows) {
    if (row.status !== "RELEASED")
      conflict("This reservation cannot be held again.");
    await moveReserved(
      tx,
      row.storeProductId,
      row.quantity,
      checkout.userId,
      checkout.id,
    );
    await tx.inventoryReservation.update({
      where: { id: row.id },
      data: { status: "HELD", releasedAt: null },
    });
  }
  await tx.checkoutSession.update({
    where: { id: checkout.id },
    data: { status: "PENDING_PAYMENT" },
  });
  await tx.payment.update({
    where: { checkoutId: checkout.id },
    data: { status: "PENDING" },
  });
  await tx.order.updateMany({
    where: { checkoutId: checkout.id, status: "PENDING_PAYMENT" },
    data: { paymentStatus: "PENDING" },
  });
}

export async function getCheckout(actor: Actor, id: unknown) {
  assertRole(actor.role, ["SHOPKEEPER", "ADMIN"]);
  return (
    (await db.checkoutSession.findFirst({
      where: {
        id: idSchema.parse(id),
        ...(actor.role === "SHOPKEEPER" ? { userId: actor.id } : {}),
      },
      omit: { requestHash: true, idempotencyKey: true, quoteHash: true },
      include: {
        orderByCheckout: { orderBy: { createdAt: "asc" } },
        paymentByCheckout: {
          select: {
            id: true,
            provider: true,
            status: true,
            amount: true,
            capturedAmount: true,
            refundedAmount: true,
          },
        },
      },
    })) ?? missing("Checkout")
  );
}
