import { createHmac, timingSafeEqual } from "node:crypto";
import { authSecret } from "@/lib/env";
import { ensureDelivery } from "@/modules/deliveries/shipment";
import { cancelPreparedDelivery } from "@/modules/deliveries/dispatch";
import { postRefundObligation } from "@/modules/finance/ledger";
import { OrderStatus, PaymentStatus, Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import {
  conflict,
  idSchema,
  invalid,
  missing,
  pageQuery,
  type Query,
} from "@/lib/trade";
import { AppError } from "@/lib/errors";
import { audit } from "@/modules/audit/service";
import { addCartLine } from "@/modules/cart/service";
import {
  endPendingCheckout,
  lockCheckout,
  reference,
  releaseReservations,
} from "@/modules/checkout/service";
import { notify } from "@/modules/notifications/service";
import { assertRole } from "@/modules/users/policy";
import { withActor, type Actor } from "@/modules/users/repository";

const sellerNext: Partial<Record<OrderStatus, OrderStatus>> = {
  PLACED: "ACCEPTED",
  ACCEPTED: "PROCESSING",
  PROCESSING: "PACKED",
  PACKED: "READY_FOR_PICKUP",
};
const early: OrderStatus[] = ["PLACED", "ACCEPTED"];
export function eligibleCancellation(role: Actor["role"], status: OrderStatus) {
  if (role === "SHOPKEEPER")
    return status === "PENDING_PAYMENT" || early.includes(status);
  if (role === "WHOLESALER")
    return early.includes(status) || status === "PROCESSING";
  return (
    role === "ADMIN" &&
    ["PLACED", "ACCEPTED", "PROCESSING", "PACKED", "READY_FOR_PICKUP"].includes(
      status,
    )
  );
}
export function needsCancellationReview(
  role: Actor["role"],
  status: OrderStatus,
) {
  if (role === "SHOPKEEPER")
    return ["PROCESSING", "PACKED", "READY_FOR_PICKUP"].includes(status);
  return (
    role === "WHOLESALER" && ["PACKED", "READY_FOR_PICKUP"].includes(status)
  );
}

export function reviewCancellation(actor: Actor, id: unknown, input: unknown) {
  const orderId = idSchema.parse(id);
  const command = z
    .object({
      action: z.enum(["request", "decline"]),
      reason: z.string().trim().min(1).max(500),
    })
    .strict()
    .parse(input);
  return withActor(actor, async (tx) => {
    const found =
      (await tx.order.findFirst({
        where: { id: orderId, ...scope(actor) },
        select: { checkoutId: true },
      })) ?? missing("Order");
    await lockCheckout(tx, found.checkoutId);
    const order = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
    if (command.action === "request") {
      if (!needsCancellationReview(actor.role, order.status))
        conflict("This order does not require cancellation review.");
      if (order.cancellationReviewStatus === "PENDING") return;
      if (order.cancellationReviewStatus === "DECLINED")
        conflict("An administrator has already reviewed this request.");
      await tx.order.update({
        where: { id: orderId },
        data: {
          cancellationReviewStatus: "PENDING",
          cancellationRequestReason: command.reason,
          cancellationRequestedAt: new Date(),
        },
      });
      const admins = await tx.user.findMany({
        where: { role: "ADMIN", status: "ACTIVE" },
        select: { id: true },
      });
      for (const admin of admins)
        await notify(
          tx,
          admin.id,
          "CANCELLATION_REVIEW",
          "Order cancellation review",
          order.orderNumber,
          "Order",
          orderId,
        );
    } else {
      assertRole(actor.role, ["ADMIN"]);
      if (order.cancellationReviewStatus !== "PENDING")
        conflict("No cancellation review is pending.");
      await tx.order.update({
        where: { id: orderId },
        data: {
          cancellationReviewStatus: "DECLINED",
          cancellationReviewedAt: new Date(),
        },
      });
      for (const userId of [order.shopkeeperId, order.wholesalerId])
        await notify(
          tx,
          userId,
          "CANCELLATION_DECLINED",
          "Cancellation request declined",
          order.orderNumber,
          "Order",
          orderId,
        );
    }
    await audit(
      tx,
      actor.id,
      command.action === "request"
        ? "CANCELLATION_REQUESTED"
        : "CANCELLATION_DECLINED",
      "Order",
      orderId,
      { reason: command.reason },
    );
  });
}

export function nextSellerStatus(status: OrderStatus) {
  return sellerNext[status];
}

function scope(actor: Actor): Prisma.OrderWhereInput {
  assertRole(actor.role, ["SHOPKEEPER", "WHOLESALER", "ADMIN"]);
  if (actor.role === "SHOPKEEPER") return { shopkeeperId: actor.id };
  if (actor.role === "WHOLESALER")
    return {
      wholesalerId: actor.id,
      store: { ownerId: actor.id },
      status: { not: "PENDING_PAYMENT" },
      checkout: { completedAt: { not: null } },
    };
  return {};
}

function orderListFilters(actor: Actor, query: Query): Prisma.OrderWhereInput {
  const { q } = pageQuery(query);
  const status = z.enum(OrderStatus).safeParse(query.status).data;
  const paymentStatus = z
    .enum(PaymentStatus)
    .safeParse(query.paymentStatus).data;
  const storeId = idSchema.safeParse(query.store).data;
  const date = z.iso.date().safeParse(query.date).data;
  const until = z.iso.date().safeParse(query.until).data ?? date;
  const since = date ? new Date(`${date}T00:00:00+05:30`) : undefined;
  const through = until
    ? new Date(new Date(`${until}T00:00:00+05:30`).getTime() + 86_400_000)
    : undefined;
  return {
    AND: [
      scope(actor),
      {
        orderNumber: q ? { contains: q, mode: "insensitive" } : undefined,
        status,
        paymentStatus,
        storeId,
        cancellationReviewStatus:
          actor.role === "ADMIN" && query.cancellation === "pending"
            ? "PENDING"
            : undefined,
        createdAt: since || through ? { gte: since, lt: through } : undefined,
      },
    ],
  };
}

export function orderList(actor: Actor, query: Query, includeNext = false) {
  const { skip, pageSize } = pageQuery(query);
  return db.order.findMany({
    where: orderListFilters(actor, query),
    include: {
      _count: { select: { orderItemByOrder: true } },
      shopkeeper: {
        select: { name: true, shopkeeper: { select: { shopName: true } } },
      },
    },
    skip,
    take: pageSize + Number(includeNext),
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
}

const orderCursor = z.tuple([z.iso.datetime(), idSchema]);
function cursorSignature(payload: string, where: Prisma.OrderWhereInput) {
  return createHmac("sha256", authSecret())
    .update(JSON.stringify(["orders:mine:v1", where, payload]))
    .digest();
}

export async function shopkeeperOrderPage(actor: Actor, query: Query) {
  assertRole(actor.role, ["SHOPKEEPER"]);
  const pageSize = Math.min(pageQuery(query).pageSize, 50);
  const filter = orderListFilters(actor, query);
  let after: Prisma.OrderWhereInput = {};
  if (query.cursor !== "start") {
    const token = z
      .string()
      .max(200)
      .regex(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/)
      .safeParse(query.cursor);
    if (!token.success) invalid("Invalid order cursor.");
    const [payload, encoded] = token.data.split(".");
    if (
      !timingSafeEqual(
        cursorSignature(payload, filter),
        Buffer.from(encoded, "base64url"),
      )
    )
      invalid("Invalid order cursor.");
    const [time, id] = orderCursor.parse(
      JSON.parse(Buffer.from(payload, "base64url").toString("utf8")),
    );
    const createdAt = new Date(time);
    after = {
      createdAt: { lte: createdAt },
      OR: [{ createdAt: { lt: createdAt } }, { createdAt, id: { lt: id } }],
    };
  }

  const rows = await db.order.findMany({
    where: { AND: [filter, after] },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: pageSize + 1,
    select: {
      id: true,
      orderNumber: true,
      createdAt: true,
      status: true,
      paymentStatus: true,
      totalAmount: true,
      store: { select: { id: true, name: true } },
    },
  });
  const items = rows.slice(0, pageSize);
  const edge = items.at(-1);
  let nextCursor: string | null = null;
  if (rows.length > pageSize && edge) {
    const payload = Buffer.from(
      JSON.stringify([edge.createdAt.toISOString(), edge.id]),
    ).toString("base64url");
    nextCursor = `${payload}.${cursorSignature(payload, filter).toString("base64url")}`;
  }
  return { items, nextCursor };
}

export async function sellerOrderMetrics(actor: Actor, storeId?: string) {
  assertRole(actor.role, ["WHOLESALER"]);
  const rows = await db.order.groupBy({
    by: ["status"],
    where: { AND: [scope(actor), { storeId }] },
    _sum: { productSubtotal: true },
    _count: { _all: true },
  });
  const counts = new Map(rows.map((row) => [row.status, row._count._all]));
  const productAmount = rows
    .filter((row) => row.status !== "CANCELLED" && row.status !== "REJECTED")
    .reduce(
      (total, row) => total.plus(row._sum.productSubtotal ?? 0),
      new Prisma.Decimal(0),
    );
  return { counts, productAmount };
}

export async function getOrder(actor: Actor, id: unknown) {
  return (
    (await db.order.findFirst({
      where: { id: idSchema.parse(id), ...scope(actor) },
      include: {
        orderItemByOrder: true,
        deliveryByOrder: { select: { id: true, status: true } },
        checkout: { select: { paymentMethod: true } },
        paymentAllocationByOrder: {
          select: {
            allocatedAmount: true,
            refundedAmount: true,
            payment: { select: { id: true, provider: true } },
          },
        },
        orderStatusHistoryByOrder: { orderBy: { createdAt: "asc" } },
        invoiceByOrder: true,
        refundByOrder: true,
        inventoryReservationByOrder: true,
      },
    })) ?? missing("Order")
  );
}

const mutation = z
  .object({
    action: z.enum(["advance", "cancel", "reject"]),
    reason: z.string().trim().max(500).optional(),
    expectedStatus: z.enum(OrderStatus),
    pickupInstructions: z.string().trim().max(500).optional(),
  })
  .strict();
const milestone = {
  ACCEPTED: "acceptedAt",
  PROCESSING: "processingAt",
  PACKED: "packedAt",
  READY_FOR_PICKUP: "readyForPickupAt",
  CANCELLED: "cancelledAt",
  REJECTED: "rejectedAt",
} as const;

export function updateOrder(actor: Actor, id: unknown, input: unknown) {
  const orderId = idSchema.parse(id);
  const command = mutation.parse(input);
  return withActor(actor, async (tx) => {
    const initial =
      (await tx.order.findFirst({ where: { id: orderId, ...scope(actor) } })) ??
      missing("Order");
    const checkout = await lockCheckout(tx, initial.checkoutId);
    const order = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
    if (order.status !== command.expectedStatus)
      conflict("The order status changed. Reload to continue.");
    let next: keyof typeof milestone;
    if (command.action === "advance") {
      assertRole(actor.role, ["WHOLESALER"]);
      if (order.status === "PLACED") {
        const payment = checkout.paymentByCheckout[0];
        const reservations = await tx.inventoryReservation.count({
          where: { orderId, status: "CONFIRMED" },
        });
        const items = await tx.orderItem.count({ where: { orderId } });
        if (
          !items ||
          items !== reservations ||
          (order.paymentStatus !== "CAPTURED" &&
            payment.method !== "CASH_ON_DELIVERY")
        )
          conflict(
            "Payment and reservations must be confirmed before accepting this order.",
          );
      }
      const status = nextSellerStatus(order.status);
      if (!status || !(status in milestone))
        conflict("The order cannot advance.");
      next = status as keyof typeof milestone;
    } else {
      if (!eligibleCancellation(actor.role, order.status))
        conflict("This order requires a different cancellation review.");
      if (!command.reason) conflict("Enter a cancellation reason.");
      if (
        command.action === "reject" &&
        (actor.role !== "WHOLESALER" || order.status !== "PLACED")
      )
        conflict("Only a newly placed store order can be rejected.");
      if (
        actor.role === "WHOLESALER" &&
        order.status === "PLACED" &&
        command.action !== "reject"
      )
        conflict("Reject this order with a reason.");
      if (order.status === "PENDING_PAYMENT") {
        await endPendingCheckout(tx, checkout.id, checkout.userId, "CANCELLED");
        return null;
      }
      next = command.action === "reject" ? "REJECTED" : "CANCELLED";
    }
    const cancels = next === "CANCELLED" || next === "REJECTED";
    await tx.order.update({
      where: { id: orderId },
      data: {
        status: next,
        [milestone[next]]: new Date(),
        ...(cancels ? { cancellationReason: command.reason } : {}),
        ...(cancels && order.cancellationReviewStatus === "PENDING"
          ? {
              cancellationReviewStatus: "APPROVED",
              cancellationReviewedAt: new Date(),
            }
          : {}),
      },
    });
    const metadata =
      next === "READY_FOR_PICKUP"
        ? {
            pickupInstructions: command.pickupInstructions || null,
            storeId: order.storeId,
            ...(await pickupPackageDetails(tx, orderId)),
          }
        : undefined;
    await tx.orderStatusHistory.create({
      data: {
        orderId,
        metadata,
        previousStatus: order.status,
        newStatus: next,
        changedById: actor.id,
        actorType: actor.role,
        reason: command.reason,
      },
    });
    await notify(
      tx,
      order.shopkeeperId,
      "ORDER_STATUS",
      `Order ${next.toLowerCase().replaceAll("_", " ")}`,
      order.orderNumber,
      "Order",
      orderId,
    );
    if (next === "READY_FOR_PICKUP")
      await ensureDelivery(tx, orderId, command.pickupInstructions);
    if (!cancels) return null;
    await cancelPreparedDelivery(tx, orderId, actor, command.reason);
    await releaseReservations(tx, actor.id, {
      checkoutId: checkout.id,
      orderId,
    });
    const survivors = await tx.order.count({
      where: {
        checkoutId: checkout.id,
        status: { notIn: ["CANCELLED", "REJECTED"] },
      },
    });
    await tx.checkoutSession.update({
      where: { id: checkout.id },
      data: { status: survivors ? "PARTIALLY_CANCELLED" : "CANCELLED" },
    });
    await notify(
      tx,
      order.wholesalerId,
      "ORDER_CANCELLED",
      "Store order cancelled",
      order.orderNumber,
      "Order",
      orderId,
    );
    const payment = checkout.paymentByCheckout[0];
    if (payment.method === "CASH_ON_DELIVERY") {
      await postRefundObligation(
        tx,
        order.id,
        order.productSubtotal,
        order.deliverySubtotal,
        true,
      );
      await tx.order.update({
        where: { id: orderId },
        data: { paymentStatus: "CANCELLED" },
      });
      if (!survivors)
        await tx.payment.update({
          where: { id: payment.id },
          data: { status: "CANCELLED" },
        });
      return null;
    }
    if (order.totalAmount.isZero()) return null;
    const allocation = await tx.paymentAllocation.findUniqueOrThrow({
      where: { paymentId_orderId: { orderId, paymentId: payment.id } },
    });
    const outstanding = await tx.refund.aggregate({
      where: {
        paymentId: payment.id,
        orderId: { not: null },
        status: { notIn: ["PROCESSED", "REJECTED"] },
      },
      _sum: { amount: true },
    });
    const amount = allocation.allocatedAmount.minus(allocation.refundedAmount);
    if (
      amount.lte(0) ||
      amount.gt(
        payment.capturedAmount
          .minus(payment.refundedAmount)
          .minus(outstanding._sum.amount ?? 0),
      )
    )
      conflict("This payment has insufficient refundable balance.");
    const refund = await tx.refund.create({
      data: {
        refundNumber: reference("GS-F"),
        paymentId: payment.id,
        orderId,
        amount,
        reason: command.reason!,
        idempotencyKey: `order:${orderId}`,
        requestedById: actor.id,
      },
    });
    await notify(
      tx,
      order.shopkeeperId,
      "REFUND_REQUESTED",
      "Refund requested",
      refund.refundNumber,
      "Order",
      orderId,
    );
    await postRefundObligation(
      tx,
      refund.id,
      allocation.productAmount,
      allocation.deliveryAmount,
    );
    return refund.id;
  });
}

export async function reorder(actor: Actor, id: unknown) {
  assertRole(actor.role, ["SHOPKEEPER"]);
  const order = await getOrder(actor, id);
  if (!order.invoiceByOrder.length)
    conflict("Only placed orders can be reordered.");
  const result = {
    added: 0,
    skipped: [] as { name: string; reason: string }[],
  };
  for (const item of order.orderItemByOrder) {
    try {
      await withActor(actor, (tx) =>
        addCartLine(tx, actor.id, item.storeProductId, item.quantity),
      );
      result.added++;
    } catch (error) {
      if (!(error instanceof AppError) && !(error instanceof z.ZodError))
        throw error;
      result.skipped.push({
        name: item.productName,
        reason:
          error instanceof AppError
            ? error.message
            : "The quantity needs adjustment.",
      });
    }
  }
  return result;
}

async function pickupPackageDetails(
  tx: Prisma.TransactionClient,
  orderId: string,
) {
  const items = await tx.orderItem.findMany({
    where: { orderId },
    select: { quantity: true, grossWeightGrams: true, netWeightGrams: true },
  });
  const packageCount = items.reduce((sum, item) => sum + item.quantity, 0);
  let weight = new Prisma.Decimal(0);
  let missingWeights = 0;
  for (const item of items) {
    const grams = item.grossWeightGrams ?? item.netWeightGrams;
    if (grams) weight = weight.plus(grams.mul(item.quantity));
    else missingWeights += item.quantity;
  }
  return {
    packageCount,
    estimatedWeightGrams: missingWeights ? null : weight.toString(),
    packagesWithoutWeight: missingWeights,
  };
}
