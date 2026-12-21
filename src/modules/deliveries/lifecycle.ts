import { isLocalApplication } from "@/config/environment";
import { emailProvider } from "@/modules/email/provider";
import { rateLimit } from "@/lib/rate-limit";
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { Prisma, type Delivery, type OrderStatus } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { conflict, idSchema, missing } from "@/lib/trade";
import { lockCheckout, reference } from "@/modules/checkout/service";
import { postLedger, postRefundObligation } from "@/modules/finance/ledger";
import { handoverStock } from "@/modules/inventory/service";
import { notify } from "@/modules/notifications/service";
import { assertRole } from "@/modules/users/policy";
import { withActor, type Actor } from "@/modules/users/repository";
import { deliveryStatus, lockDelivery } from "./dispatch";
import { distanceKm, type Tx } from "./shipment";
import { audit } from "@/modules/audit/service";

const point = z
  .object({
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    accuracyMeters: z.number().min(0).max(10000).optional(),
  })
  .strict();
const inspectionSchema = z
  .array(
    z
      .object({
        itemId: idSchema,
        sellable: z.number().int().min(0),
        damaged: z.number().int().min(0),
        missing: z.number().int().min(0),
      })
      .strict(),
  )
  .min(1)
  .max(200);
const typeSchema = z.enum(["PICKUP", "DROPOFF", "RETURN"]);
const stage = {
  PICKUP: "ARRIVED_AT_PICKUP",
  DROPOFF: "ARRIVED_AT_DROPOFF",
  RETURN: "RETURNING_TO_STORE",
} as const;
const terminal = {
  PICKUP: "PICKED_UP",
  DROPOFF: "DELIVERED",
  RETURN: "RETURNED_TO_STORE",
} as const;

async function scopedDelivery(tx: Tx, actor: Actor, id: string) {
  const row =
    (await tx.delivery.findFirst({
      where: { id, ...scope(actor) },
      include: { order: { select: { checkoutId: true } } },
    })) ?? missing("Delivery");
  await lockCheckout(tx, row.order.checkoutId);
  const delivery = await lockDelivery(tx, id);
  const order = await tx.order.findUniqueOrThrow({
    where: { id: delivery.orderId },
  });
  if (
    actor.role === "DELIVERY_PERSON" &&
    delivery.currentDeliveryPartnerId !== actor.id
  )
    missing("Delivery");
  if (actor.role === "WHOLESALER" && order.wholesalerId !== actor.id)
    missing("Delivery");
  return { delivery, order };
}
export function scope(actor: Actor): Prisma.DeliveryWhereInput {
  switch (actor.role) {
    case "ADMIN":
      return {};
    case "DELIVERY_PERSON":
      return { currentDeliveryPartnerId: actor.id };
    case "WHOLESALER":
      return { store: { ownerId: actor.id } };
    case "SHOPKEEPER":
      return { shopkeeperId: actor.id };
  }
}

function codeHash(id: string, type: string, code: string) {
  const secret = process.env.DELIVERY_OTP_SECRET || process.env.AUTH_SECRET;
  if (!secret || secret.length < 32)
    conflict("Configure delivery verification before issuing codes.");
  return createHmac("sha256", secret)
    .update(`${id}:${type}:${code}`)
    .digest("hex");
}
export async function issueCode(
  actor: Actor,
  id: unknown,
  input: unknown,
  inspectionInput?: unknown,
) {
  const deliveryId = idSchema.parse(id),
    type = typeSchema.parse(input);
  assertRole(actor.role, [type === "DROPOFF" ? "SHOPKEEPER" : "WHOLESALER"]);
  const local = isLocalApplication();
  await rateLimit("delivery.issue", actor.id, 30, 600);
  const mail = local ? null : emailProvider();
  const result = await withActor(actor, async (tx) => {
    const { delivery, order } = await scopedDelivery(tx, actor, deliveryId);
    if (
      delivery.status !== stage[type] &&
      !(type === "DROPOFF" && delivery.status === "OUT_FOR_DELIVERY")
    )
      conflict("Verification is unavailable at this delivery stage.");
    const now = new Date();
    if (
      await tx.deliveryVerification.findFirst({
        where: {
          deliveryId,
          verificationType: type,
          createdAt: { gt: new Date(now.getTime() - 30_000) },
        },
      })
    )
      conflict("Wait 30 seconds before issuing another code.");
    if (type === "RETURN") {
      const inspection = inspectionSchema.parse(inspectionInput);
      const items = await tx.orderItem.findMany({
        where: { orderId: order.id },
        select: { id: true, quantity: true },
      });
      if (
        items.length !== inspection.length ||
        new Set(inspection.map((line) => line.itemId)).size !== items.length ||
        items.some((item) => {
          const line = inspection.find((entry) => entry.itemId === item.id);
          return (
            !line ||
            line.sellable + line.damaged + line.missing !== item.quantity
          );
        })
      )
        conflict("Account for every package before confirming the return.");
      await tx.delivery.update({
        where: { id: deliveryId },
        data: { returnInspection: inspection },
      });
    }
    const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
    await tx.deliveryVerification.updateMany({
      where: {
        deliveryId,
        verificationType: type,
        verifiedAt: null,
        invalidatedAt: null,
      },
      data: { invalidatedAt: now },
    });
    const expiresAt = new Date(now.getTime() + 5 * 60_000);
    const verification = await tx.deliveryVerification.create({
      data: {
        deliveryId,
        verificationType: type,
        codeHash: codeHash(deliveryId, type, code),
        expiresAt,
      },
    });
    return {
      code,
      expiresAt: expiresAt.toISOString(),
      verificationId: verification.id,
    };
  });
  if (mail) {
    try {
      const user = await db.user.findUniqueOrThrow({
        where: { id: actor.id },
        select: { email: true, emailVerifiedAt: true },
      });
      if (!user.emailVerifiedAt)
        conflict("Verify your email before requesting delivery codes.");
      await mail.send({
        to: user.email,
        subject: "Your GramSupply delivery verification code",
        text: `Your ${type.toLowerCase()} code is ${result.code}. It expires in five minutes. Share it only at the corresponding handover.`,
      });
    } catch {
      await db.deliveryVerification.updateMany({
        where: { id: result.verificationId, verifiedAt: null },
        data: { invalidatedAt: new Date() },
      });
      conflict(
        "Could not send the verification code. Please try again shortly.",
      );
    }
  }
  return {
    ...(local ? { code: result.code } : {}),
    expiresAt: result.expiresAt,
  };
}

async function setOrderStage(
  tx: Tx,
  order: { id: string; status: OrderStatus },
  status: OrderStatus,
  actor: Actor,
  now: Date,
) {
  await tx.order.update({
    where: { id: order.id },
    data: { status, deliveredAt: status === "DELIVERED" ? now : undefined },
  });
  await tx.orderStatusHistory.create({
    data: {
      orderId: order.id,
      previousStatus: order.status,
      newStatus: status,
      actorType: actor.role,
      changedById: actor.id,
    },
  });
}
async function notifyParticipants(
  tx: Tx,
  delivery: Delivery,
  wholesalerId: string,
) {
  for (const userId of [delivery.shopkeeperId, wholesalerId])
    await notify(
      tx,
      userId,
      `DELIVERY_${delivery.status}`,
      delivery.status.toLowerCase().replaceAll("_", " "),
      delivery.deliveryNumber,
      "Delivery",
      delivery.id,
    );
}
type Order = Prisma.OrderGetPayload<Record<string, never>>;
async function completeDelivery(
  tx: Tx,
  delivery: Delivery,
  order: Order,
  actor: Actor,
  now: Date,
  cashConfirmed: boolean,
) {
  const assignment = await tx.deliveryAssignment.findFirstOrThrow({
    where: {
      deliveryId: delivery.id,
      deliveryPartnerId: actor.id,
      status: "ACCEPTED",
    },
  });
  const checkout = await tx.checkoutSession.findUniqueOrThrow({
    where: { id: order.checkoutId },
    include: { paymentByCheckout: true },
  });
  if (checkout.paymentMethod === "CASH_ON_DELIVERY" && !cashConfirmed)
    conflict("Confirm the full cash amount before completing delivery.");
  if (checkout.paymentMethod === "ONLINE" && order.paymentStatus !== "CAPTURED")
    conflict("Payment must be captured before delivery completion.");
  if (checkout.paymentMethod === "CASH_ON_DELIVERY") {
    const payment = checkout.paymentByCheckout[0];
    await tx.payment.update({
      where: { id: payment.id },
      data: { capturedAmount: { increment: order.totalAmount } },
    });
    await tx.order.update({
      where: { id: order.id },
      data: { paymentStatus: "CAPTURED" },
    });
    await tx.deliveryProof.create({
      data: {
        deliveryId: delivery.id,
        uploadedById: actor.id,
        proofType: "CUSTOMER_CONFIRMATION",
        notes: "Drop-off code and full cash collection verified.",
      },
    });
    await tx.cashCollection.create({
      data: {
        deliveryId: delivery.id,
        deliveryPartnerId: actor.id,
        amount: order.totalAmount,
        collectedAt: now,
      },
    });
    await postLedger(tx, "Delivery", delivery.id, "COD_COLLECTED", [
      ["PARTNER_CASH_HELD", order.totalAmount, 0],
      ["CUSTOMER_RECEIVABLE", 0, order.totalAmount],
    ]);
  }
  const holdDays = Number(process.env.SETTLEMENT_HOLD_DAYS ?? 0);
  const availableAt = new Date(
    now.getTime() +
      (Number.isInteger(holdDays) && holdDays >= 0 && holdDays <= 30
        ? holdDays
        : 0) *
        86400_000,
  );
  const status = availableAt > now ? "PENDING" : "AVAILABLE";
  await tx.sellerPayable.create({
    data: {
      orderId: order.id,
      storeId: order.storeId,
      wholesalerId: order.wholesalerId,
      grossProductAmount: order.productSubtotal,
      netPayableAmount: order.productSubtotal,
      recognizedAt: now,
      availableAt,
      status,
    },
  });
  await tx.deliveryEarning.create({
    data: {
      deliveryId: delivery.id,
      deliveryPartnerId: actor.id,
      assignmentId: assignment.id,
      grossAmount: assignment.offeredPayout,
      netAmount: assignment.offeredPayout,
      payoutPolicySnapshot:
        assignment.payoutPolicySnapshot as Prisma.InputJsonValue,
      availableAt,
      status,
    },
  });
  await postLedger(tx, "Delivery", delivery.id, "DELIVERY_REVENUE_RECOGNIZED", [
    ["DEFERRED_DELIVERY_REVENUE", order.deliverySubtotal, 0],
    ["DELIVERY_REVENUE", 0, order.deliverySubtotal],
  ]);
  await postLedger(tx, "Delivery", delivery.id, "DELIVERY_EARNING_FINALIZED", [
    ["DELIVERY_EXPENSE", assignment.offeredPayout, 0],
    ["DELIVERY_PARTNER_PAYABLE", 0, assignment.offeredPayout],
  ]);
  const updated = await deliveryStatus(
    tx,
    delivery,
    "DELIVERED",
    actor,
    undefined,
    { deliveredAt: now, finalPartnerPayout: assignment.offeredPayout },
  );
  await setOrderStage(tx, order, "DELIVERED", actor, now);
  await tx.deliveryAssignment.update({
    where: { id: assignment.id },
    data: { status: "COMPLETED", completedAt: now },
  });
  await tx.deliveryPersonProfile.update({
    where: { userId: actor.id },
    data: {
      availabilityStatus: "AVAILABLE",
      totalCompletedDeliveries: { increment: 1 },
    },
  });
  const remaining = await tx.order.count({
    where: {
      checkoutId: order.checkoutId,
      status: { notIn: ["DELIVERED", "CANCELLED", "REJECTED"] },
    },
  });
  if (!remaining) {
    await tx.checkoutSession.update({
      where: { id: order.checkoutId },
      data: { status: "COMPLETED" },
    });
    if (checkout.paymentMethod === "CASH_ON_DELIVERY")
      await tx.payment.update({
        where: { checkoutId: order.checkoutId },
        data: { status: "CAPTURED" },
      });
  }
  await notify(
    tx,
    actor.id,
    "DELIVERY_EARNING",
    "Delivery earning recorded",
    delivery.deliveryNumber,
    "Delivery",
    delivery.id,
  );
  await notifyParticipants(tx, updated, order.wholesalerId);
}

export async function verifyCode(actor: Actor, id: unknown, input: unknown) {
  assertRole(actor.role, ["DELIVERY_PERSON"]);
  const deliveryId = idSchema.parse(id);
  const { type, code, cashConfirmed } = z
    .object({
      type: typeSchema,
      code: z.string().regex(/^\d{6}$/),
      cashConfirmed: z.boolean().optional(),
    })
    .strict()
    .parse(input);
  await rateLimit("delivery.verify", actor.id, 40, 600);
  const ok = await withActor(actor, async (tx) => {
    const { delivery, order } = await scopedDelivery(tx, actor, deliveryId);
    const already = await tx.deliveryVerification.findFirst({
      where: { deliveryId, verificationType: type, verifiedAt: { not: null } },
    });
    if (already) return true;
    if (delivery.status !== stage[type])
      conflict("Verification is unavailable at this delivery stage.");
    const verification = await tx.deliveryVerification.findFirst({
      where: {
        deliveryId,
        verificationType: type,
        invalidatedAt: null,
        verifiedAt: null,
      },
      orderBy: { createdAt: "desc" },
    });
    const now = new Date();
    if (
      !verification ||
      verification.expiresAt <= now ||
      verification.attemptCount >= verification.maximumAttempts
    )
      return false;
    if (
      !timingSafeEqual(
        Buffer.from(codeHash(deliveryId, type, code), "hex"),
        Buffer.from(verification.codeHash, "hex"),
      )
    ) {
      await tx.deliveryVerification.update({
        where: { id: verification.id },
        data: { attemptCount: { increment: 1 } },
      });
      return false;
    }
    if (type === "DROPOFF")
      await completeDelivery(tx, delivery, order, actor, now, !!cashConfirmed);
    else {
      const received =
        type === "RETURN"
          ? new Map(
              inspectionSchema
                .parse(delivery.returnInspection)
                .map((line) => [line.itemId, line.sellable]),
            )
          : undefined;
      await handoverStock(tx, order.id, order.storeId, actor.id, received);
      const next = await deliveryStatus(
        tx,
        delivery,
        terminal[type],
        actor,
        undefined,
        type === "PICKUP" ? { pickedUpAt: now } : {},
      );
      await setOrderStage(
        tx,
        order,
        type === "PICKUP" ? "PICKED_UP" : "CANCELLED",
        actor,
        now,
      );
      if (type === "RETURN") {
        const checkout = await tx.checkoutSession.findUniqueOrThrow({
          where: { id: order.checkoutId },
          include: { paymentByCheckout: true },
        });
        const payment = checkout.paymentByCheckout[0];
        if (payment.method === "ONLINE" && order.totalAmount.gt(0)) {
          const refund = await tx.refund.create({
            data: {
              refundNumber: reference("GS-F"),
              paymentId: payment.id,
              orderId: order.id,
              amount: order.totalAmount,
              idempotencyKey: `order:${order.id}`,
              reason: "Delivery returned to store",
              requestedById: actor.id,
            },
          });
          await postRefundObligation(
            tx,
            refund.id,
            order.productSubtotal,
            order.deliverySubtotal,
          );
        } else if (payment.method === "CASH_ON_DELIVERY") {
          await postRefundObligation(
            tx,
            order.id,
            order.productSubtotal,
            order.deliverySubtotal,
            true,
          );
          await tx.order.update({
            where: { id: order.id },
            data: { paymentStatus: "CANCELLED" },
          });
        }
        const survivors = await tx.order.count({
          where: {
            checkoutId: order.checkoutId,
            status: { notIn: ["CANCELLED", "REJECTED"] },
          },
        });
        await tx.checkoutSession.update({
          where: { id: order.checkoutId },
          data: { status: survivors ? "PARTIALLY_CANCELLED" : "CANCELLED" },
        });
        await tx.deliveryAssignment.updateMany({
          where: { deliveryId, status: "ACCEPTED" },
          data: { status: "CANCELLED", cancelledAt: now },
        });
        await tx.deliveryPersonProfile.update({
          where: { userId: actor.id },
          data: { availabilityStatus: "AVAILABLE" },
        });
      }
      await notifyParticipants(tx, next, order.wholesalerId);
    }
    await tx.deliveryVerification.update({
      where: { id: verification.id },
      data: { verifiedAt: now },
    });
    return true;
  });
  if (!ok)
    conflict(
      "The code is incorrect, expired, or has reached its attempt limit.",
    );
}

const progression = {
  ASSIGNED: "EN_ROUTE_TO_PICKUP",
  EN_ROUTE_TO_PICKUP: "ARRIVED_AT_PICKUP",
  PICKED_UP: "OUT_FOR_DELIVERY",
  OUT_FOR_DELIVERY: "ARRIVED_AT_DROPOFF",
  RETURN_REQUIRED: "RETURNING_TO_STORE",
} as const;
const issueTypes = [
  "CUSTOMER_UNAVAILABLE",
  "INCORRECT_ADDRESS",
  "VEHICLE_BREAKDOWN",
  "DAMAGED_PACKAGE",
  "MISSING_PACKAGE",
  "STORE_NOT_READY",
  "PAYMENT_COLLECTION_FAILED",
  "OTHER",
] as const;

export function operateDelivery(actor: Actor, id: unknown, input: unknown) {
  const deliveryId = idSchema.parse(id);
  const command = z
    .discriminatedUnion("action", [
      z.object({
        action: z.literal("advance"),
        reason: z.string().trim().min(5).max(300).optional(),
        expected: z.enum([
          "ASSIGNED",
          "EN_ROUTE_TO_PICKUP",
          "PICKED_UP",
          "OUT_FOR_DELIVERY",
          "RETURN_REQUIRED",
        ]),
      }),
      z.object({
        action: z.literal("report"),
        issueType: z.enum(issueTypes),
        description: z.string().trim().min(5).max(500),
      }),
      z.object({
        action: z.enum(["return", "reassign"]),
        reason: z.string().trim().min(3).max(500),
      }),
      z.object({
        action: z.literal("resolve"),
        issueId: idSchema,
        resolution: z.string().trim().min(3).max(500),
      }),
    ])
    .parse(input);
  return withActor(actor, async (tx) => {
    const { delivery, order } = await scopedDelivery(tx, actor, deliveryId);
    const now = new Date();
    if (command.action === "report") {
      const open = await tx.deliveryIssue.findFirst({
        where: {
          deliveryId,
          reportedById: actor.id,
          status: { not: "RESOLVED" },
        },
      });
      if (open) conflict("You already have an open issue for this delivery.");
      const admins = await tx.user.findMany({
        where: { role: "ADMIN", status: "ACTIVE" },
        take: 50,
        select: { id: true },
      });
      for (const admin of admins)
        await notify(
          tx,
          admin.id,
          "DELIVERY_ISSUE",
          "Delivery issue reported",
          delivery.deliveryNumber,
          "Delivery",
          deliveryId,
        );
      await tx.deliveryIssue.create({
        data: {
          deliveryId,
          reportedById: actor.id,
          issueType: command.issueType,
          description: command.description,
        },
      });
      if (
        actor.role === "DELIVERY_PERSON" &&
        [
          "ASSIGNED",
          "EN_ROUTE_TO_PICKUP",
          "ARRIVED_AT_PICKUP",
          "PICKED_UP",
          "OUT_FOR_DELIVERY",
          "ARRIVED_AT_DROPOFF",
        ].includes(delivery.status)
      ) {
        const failed = await deliveryStatus(
          tx,
          delivery,
          "DELIVERY_FAILED",
          actor,
          command.description,
          { failedAt: now },
        );
        await notifyParticipants(tx, failed, order.wholesalerId);
      }
      return;
    }
    if (command.action === "advance") {
      assertRole(actor.role, ["DELIVERY_PERSON"]);
      if (delivery.status !== command.expected)
        conflict("Delivery status changed. Reload to continue.");
      const next = progression[command.expected];
      if (next === "ARRIVED_AT_PICKUP" || next === "ARRIVED_AT_DROPOFF") {
        const pickup = next === "ARRIVED_AT_PICKUP";
        const expectedLat = pickup
          ? delivery.pickupLatitude
          : delivery.dropoffLatitude;
        const expectedLng = pickup
          ? delivery.pickupLongitude
          : delivery.dropoffLongitude;
        const latest = await tx.deliveryLocation.findFirst({
          where: {
            deliveryId,
            deliveryPartnerId: actor.id,
            recordedAt: { gte: new Date(now.getTime() - 120_000) },
            accuracyMeters: { lte: 100 },
          },
          orderBy: { recordedAt: "desc" },
        });
        const configured = Number(
          process.env.DELIVERY_ARRIVAL_RADIUS_METERS ?? 200,
        );
        const radius =
          Number.isInteger(configured) && configured >= 50 && configured <= 2000
            ? configured
            : 200;
        const within =
          latest &&
          expectedLat !== null &&
          expectedLng !== null &&
          (
            await distanceKm(
              tx,
              [latest.latitude, latest.longitude],
              [expectedLat, expectedLng],
            )
          )
            .mul(1000)
            .lte(radius + (latest.accuracyMeters ?? 0));
        if (!within) {
          if (!command.reason)
            conflict(
              "Share a recent location near the destination or enter an arrival exception reason.",
            );
          await audit(
            tx,
            actor.id,
            "DELIVERY_ARRIVAL_EXCEPTION",
            "Delivery",
            deliveryId,
            { stage: next, reason: command.reason },
          );
        }
      }
      const updated = await deliveryStatus(
        tx,
        delivery,
        next,
        actor,
        command.reason,
        {
          pickupArrivalAt: next === "ARRIVED_AT_PICKUP" ? now : undefined,
          deliveryArrivalAt: next === "ARRIVED_AT_DROPOFF" ? now : undefined,
        },
      );
      if (next === "OUT_FOR_DELIVERY")
        await setOrderStage(tx, order, "OUT_FOR_DELIVERY", actor, now);
      await notifyParticipants(tx, updated, order.wholesalerId);
      return;
    }
    assertRole(actor.role, ["ADMIN"]);
    if (command.action === "resolve") {
      const result = await tx.deliveryIssue.updateMany({
        where: { id: command.issueId, deliveryId, status: { not: "RESOLVED" } },
        data: {
          status: "RESOLVED",
          resolution: command.resolution,
          resolvedById: actor.id,
          resolvedAt: now,
        },
      });
      if (!result.count) missing("Issue");
      await audit(
        tx,
        actor.id,
        "DELIVERY_ISSUE_RESOLVED",
        "Delivery",
        deliveryId,
        { issueId: command.issueId, resolution: command.resolution },
      );
      return;
    }
    if (command.action === "return") {
      if (delivery.status !== "DELIVERY_FAILED" || !delivery.pickedUpAt)
        conflict("Only failed picked-up deliveries can be returned.");
      await deliveryStatus(
        tx,
        delivery,
        "RETURN_REQUIRED",
        actor,
        command.reason,
      );
      await audit(
        tx,
        actor.id,
        "DELIVERY_RETURN_REQUESTED",
        "Delivery",
        deliveryId,
        { reason: command.reason },
      );
      return;
    }
    if (
      delivery.pickedUpAt ||
      ![
        "OFFERED",
        "ASSIGNED",
        "EN_ROUTE_TO_PICKUP",
        "ARRIVED_AT_PICKUP",
        "DELIVERY_FAILED",
      ].includes(delivery.status)
    )
      conflict("Complete a store return for a shipment already picked up.");
    await tx.deliveryAssignment.updateMany({
      where: { deliveryId, status: { in: ["OFFERED", "ACCEPTED"] } },
      data: {
        status: "CANCELLED",
        cancelledAt: now,
        rejectionReason: command.reason,
      },
    });
    if (delivery.currentDeliveryPartnerId)
      await tx.deliveryPersonProfile.update({
        where: { userId: delivery.currentDeliveryPartnerId },
        data: { availabilityStatus: "AVAILABLE" },
      });
    await tx.deliveryVerification.updateMany({
      where: { deliveryId, verifiedAt: null, invalidatedAt: null },
      data: { invalidatedAt: now },
    });
    await audit(
      tx,
      actor.id,
      "DELIVERY_REASSIGNMENT_RELEASED",
      "Delivery",
      deliveryId,
      { reason: command.reason },
    );
    await deliveryStatus(
      tx,
      delivery,
      "PENDING_ASSIGNMENT",
      actor,
      command.reason,
      {
        currentDeliveryPartnerId: null,
        assignedAt: null,
        pickupArrivalAt: null,
      },
    );
  });
}

export function recordLocation(actor: Actor, input: unknown, id?: string) {
  assertRole(actor.role, ["DELIVERY_PERSON"]);
  const values = point.parse(input);
  return withActor(actor, async (tx) => {
    const profile = await tx.deliveryPersonProfile.findFirstOrThrow({
      where: { userId: actor.id },
    });
    if (
      profile.verificationStatus !== "VERIFIED" ||
      profile.availabilityStatus === "OFFLINE"
    )
      conflict("Enable availability before sharing your location.");
    const now = new Date();
    if (
      profile.locationUpdatedAt &&
      now.getTime() - profile.locationUpdatedAt.getTime() < 10_000
    )
      conflict("Wait 10 seconds between updates.");
    if (id) {
      const delivery = await lockDelivery(tx, idSchema.parse(id));
      if (
        delivery.currentDeliveryPartnerId !== actor.id ||
        ![
          "ASSIGNED",
          "EN_ROUTE_TO_PICKUP",
          "ARRIVED_AT_PICKUP",
          "PICKED_UP",
          "OUT_FOR_DELIVERY",
          "ARRIVED_AT_DROPOFF",
          "RETURN_REQUIRED",
          "RETURNING_TO_STORE",
        ].includes(delivery.status)
      )
        missing("Active delivery");
      await tx.deliveryLocation.create({
        data: {
          deliveryId: delivery.id,
          deliveryPartnerId: actor.id,
          ...values,
          recordedAt: now,
        },
      });
    }
    await tx.deliveryPersonProfile.update({
      where: { userId: actor.id },
      data: {
        currentLatitude: values.latitude,
        currentLongitude: values.longitude,
        locationUpdatedAt: now,
      },
    });
  });
}

export function listDeliveries(
  actor: Actor,
  status: Prisma.DeliveryWhereInput["status"],
  window: { skip: number; take: number },
) {
  return db.delivery.findMany({
    where: { ...scope(actor), status },
    orderBy: [{ readyAt: "desc" }, { id: "desc" }],
    ...window,
    select: {
      id: true,
      deliveryNumber: true,
      orderId: true,
      status: true,
      readyAt: true,
      deliveryCharge: true,
      estimatedDistanceKm: true,
      packageCount: true,
    },
  });
}

export function measurePackages(actor: Actor, id: unknown, input: unknown) {
  assertRole(actor.role, ["WHOLESALER"]);
  const deliveryId = idSchema.parse(id);
  const measurement = z
    .string()
    .regex(/^\d{1,12}(?:\.\d{1,3})?$/)
    .refine((value) => Number(value) > 0);
  const { totalWeightGrams, totalVolumeCm3 } = z
    .object({ totalWeightGrams: measurement, totalVolumeCm3: measurement })
    .strict()
    .parse(input);
  return withActor(actor, async (tx) => {
    const { delivery } = await scopedDelivery(tx, actor, deliveryId);
    if (delivery.status !== "PENDING_ASSIGNMENT")
      conflict(
        "Package measurements can only change before offering the shipment.",
      );
    await tx.delivery.update({
      where: { id: deliveryId },
      data: { totalWeightGrams, totalVolumeCm3 },
    });
    await audit(tx, actor.id, "SHIPMENT_MEASURED", "Delivery", deliveryId, {
      totalWeightGrams,
      totalVolumeCm3,
    });
  });
}
