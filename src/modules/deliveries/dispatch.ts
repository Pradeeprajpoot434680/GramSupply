import {
  Prisma,
  VehicleType,
  type Delivery,
  type DeliveryPayoutPolicy,
} from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { conflict, idSchema, missing, money } from "@/lib/trade";
import { audit } from "@/modules/audit/service";
import { notify } from "@/modules/notifications/service";
import { decimal } from "@/modules/finance/ledger";
import { assertRole, assertAccountAccess } from "@/modules/users/policy";
import { withActor, type Actor } from "@/modules/users/repository";
import { ensureDelivery, type Tx } from "./shipment";

export async function lockDelivery(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT id FROM "Delivery" WHERE id=${id}::uuid FOR UPDATE`;
  return (
    (await tx.delivery.findUnique({ where: { id } })) ?? missing("Delivery")
  );
}
export async function deliveryStatus(
  tx: Tx,
  delivery: Delivery,
  status: Delivery["status"],
  actor?: Actor,
  reason?: string,
  extra: Prisma.DeliveryUncheckedUpdateInput = {},
) {
  const row = await tx.delivery.update({
    where: { id: delivery.id },
    data: { ...extra, status },
  });
  await tx.deliveryStatusHistory.create({
    data: {
      deliveryId: delivery.id,
      previousStatus: delivery.status,
      newStatus: status,
      actorId: actor?.id,
      actorType: actor?.role ?? "SYSTEM",
      reason,
    },
  });
  return row;
}
export const activePolicy = (tx: Tx, type: VehicleType) =>
  tx.deliveryPayoutPolicy.findFirst({
    where: {
      active: true,
      effectiveFrom: { lte: new Date() },
      AND: [
        { OR: [{ vehicleType: type }, { vehicleType: null }] },
        { OR: [{ effectiveTo: null }, { effectiveTo: { gt: new Date() } }] },
      ],
    },
    orderBy: [
      { vehicleType: { sort: "asc", nulls: "last" } },
      { effectiveFrom: "desc" },
      { version: "desc" },
    ],
  });
export function payout(
  policy: Pick<
    DeliveryPayoutPolicy,
    | "basePayout"
    | "pickupDistanceRate"
    | "deliveryDistanceRate"
    | "weightRate"
    | "minimumPayout"
    | "maximumPayout"
  >,
  pickup: Prisma.Decimal,
  delivery: Prisma.Decimal,
  grams: Prisma.Decimal,
) {
  return Prisma.Decimal.min(
    policy.maximumPayout,
    Prisma.Decimal.max(
      policy.minimumPayout,
      policy.basePayout
        .plus(policy.pickupDistanceRate.mul(pickup))
        .plus(policy.deliveryDistanceRate.mul(delivery))
        .plus(policy.weightRate.mul(grams.div(1000))),
    ),
  ).toDecimalPlaces(2);
}
const capacitySchema = z
  .object({
    vehicleType: z.enum(VehicleType),
    maximumWeightKg: money,
    maximumVolumeCm3: money,
    active: z.boolean(),
  })
  .strict();
const policySchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    vehicleType: z.enum(VehicleType).nullable(),
    basePayout: money,
    pickupDistanceRate: money,
    deliveryDistanceRate: money,
    weightRate: money,
    minimumPayout: money,
    maximumPayout: money,
    active: z.boolean(),
  })
  .strict();
export function configureCapacity(actor: Actor, input: unknown) {
  assertRole(actor.role, ["ADMIN"]);
  const values = capacitySchema.parse(input);
  if (
    decimal(values.maximumWeightKg).lte(0) ||
    decimal(values.maximumVolumeCm3).lte(0)
  )
    conflict("Enter positive vehicle capacities.");
  return withActor(actor, async (tx) => {
    const row = await tx.vehicleCapacity.upsert({
      where: { vehicleType: values.vehicleType },
      update: values,
      create: values,
    });
    await audit(
      tx,
      actor.id,
      "VEHICLE_CAPACITY_CONFIGURED",
      "VehicleCapacity",
      row.id,
    );
  });
}
export function savePayoutPolicy(actor: Actor, input: unknown) {
  assertRole(actor.role, ["ADMIN"]);
  const values = policySchema.parse(input);
  if (decimal(values.minimumPayout).gt(values.maximumPayout))
    conflict("The payout minimum exceeds its maximum.");
  return withActor(actor, async (tx) => {
    await tx.$queryRaw`SELECT true FROM pg_advisory_xact_lock(602115)`;
    const last = await tx.deliveryPayoutPolicy.findFirst({
      where: { name: values.name },
      orderBy: { version: "desc" },
    });
    const now = new Date();
    if (values.active)
      await tx.deliveryPayoutPolicy.updateMany({
        where: {
          active: true,
          vehicleType: values.vehicleType,
          effectiveTo: null,
        },
        data: { effectiveTo: now },
      });
    const row = await tx.deliveryPayoutPolicy.create({
      data: {
        ...values,
        createdById: actor.id,
        effectiveFrom: now,
        version: (last?.version ?? 0) + 1,
      },
    });
    await audit(
      tx,
      actor.id,
      "PAYOUT_POLICY_CREATED",
      "DeliveryPayoutPolicy",
      row.id,
    );
  });
}

type Candidate = {
  userId: string;
  name: string;
  vehicleType: VehicleType;
  kilometres: number;
};
export async function candidates(
  tx: Tx,
  delivery: Delivery,
  partnerId?: string,
  exceptOfferId?: string,
) {
  if (
    delivery.pickupLatitude === null ||
    delivery.pickupLongitude === null ||
    !delivery.totalWeightGrams ||
    !delivery.totalVolumeCm3 ||
    !delivery.estimatedDistanceKm
  )
    return [];
  return tx.$queryRaw<Candidate[]>`
    WITH eligible AS (
      SELECT p."userId",u.name,p."vehicleType"::text AS "vehicleType",p."serviceRadiusKm",p."lastOfferedAt",public.gramsupply_delivery_km(
        p."currentLatitude",p."currentLongitude",${delivery.pickupLatitude}::float8,${delivery.pickupLongitude}::float8
      ) AS kilometres
      FROM "DeliveryPersonProfile" p JOIN "User" u ON u.id=p."userId"
      JOIN "VehicleCapacity" c ON c."vehicleType"=p."vehicleType" AND c.active
      WHERE p."verificationStatus"='VERIFIED' AND p."availabilityStatus"='AVAILABLE' AND u.status='ACTIVE'
      AND u.role='DELIVERY_PERSON' AND p."locationUpdatedAt">NOW()-INTERVAL '20 minutes'
      AND p."currentLatitude" IS NOT NULL AND p."currentLongitude" IS NOT NULL
      AND LEAST(c."maximumWeightKg", COALESCE(p."maximumLoadKg",c."maximumWeightKg"))*1000 >= ${delivery.totalWeightGrams}
      AND LEAST(c."maximumVolumeCm3", COALESCE(p."maximumLoadVolumeCm3",c."maximumVolumeCm3")) >= ${delivery.totalVolumeCm3}
      AND NOT EXISTS (SELECT 1 FROM "DeliveryAssignment" a WHERE a."deliveryPartnerId"=p."userId"
        AND (${exceptOfferId ?? null}::uuid IS NULL OR a.id<>${exceptOfferId ?? null}::uuid)
        AND (a.status='ACCEPTED' OR (a.status='OFFERED' AND a."expiresAt">NOW())))
      AND NOT EXISTS (SELECT 1 FROM "DeliveryAssignment" a WHERE a."deliveryPartnerId"=p."userId" AND a."deliveryId"=${delivery.id}::uuid
        AND a.status IN ('DECLINED','EXPIRED') AND a."offeredAt">NOW()-INTERVAL '30 minutes')
      AND (${partnerId ?? null}::uuid IS NULL OR p."userId"=${partnerId ?? null}::uuid)
    ) SELECT "userId",name,"vehicleType",kilometres FROM eligible WHERE kilometres<="serviceRadiusKm"
    ORDER BY kilometres,"lastOfferedAt" NULLS FIRST,"userId" LIMIT 20`;
}

export async function offerLocked(
  tx: Tx,
  delivery: Delivery,
  actor?: Actor,
  partnerId?: string,
) {
  if (delivery.status !== "PENDING_ASSIGNMENT") return null;
  for (const proposed of await candidates(tx, delivery, partnerId)) {
    const locked = await tx.$queryRaw<
      { id: string }[]
    >`SELECT id FROM "User" WHERE id=${proposed.userId}::uuid FOR NO KEY UPDATE SKIP LOCKED`;
    if (!locked.length) continue;
    const [candidate] = await candidates(tx, delivery, proposed.userId);
    if (!candidate) continue;
    const policy = await activePolicy(tx, candidate.vehicleType);
    if (!policy) continue;
    const pickup = decimal(candidate.kilometres).toDecimalPlaces(3);
    const distance = delivery.estimatedDistanceKm!;
    const amount = payout(policy, pickup, distance, delivery.totalWeightGrams!);
    const offer = await tx.deliveryAssignment.create({
      data: {
        deliveryId: delivery.id,
        deliveryPartnerId: candidate.userId,
        assignedById: actor?.id,
        assignmentType: actor ? "MANUAL" : "AUTOMATIC",
        estimatedPickupDistanceKm: pickup,
        estimatedDeliveryDistanceKm: distance,
        offeredPayout: amount,
        payoutPolicySnapshot: JSON.parse(JSON.stringify(policy)),
        expiresAt: new Date(Date.now() + 5 * 60_000),
      },
    });
    await tx.deliveryPersonProfile.update({
      where: { userId: candidate.userId },
      data: { lastOfferedAt: new Date() },
    });
    await deliveryStatus(
      tx,
      delivery,
      "OFFERED",
      actor,
      actor
        ? "Admin selected eligible partner"
        : "Nearest eligible partner with adequate vehicle capacity",
      { estimatedPartnerPayout: amount },
    );
    await notify(
      tx,
      candidate.userId,
      "DELIVERY_OFFER",
      "New delivery offer",
      delivery.deliveryNumber,
      "Delivery",
      delivery.id,
    );
    return offer;
  }
  return null;
}

export async function offerDelivery(
  id: string,
  actor?: Actor,
  partnerId?: string,
) {
  if (actor) assertRole(actor.role, ["ADMIN"]);
  const work = async (tx: Tx) => {
    const delivery = await lockDelivery(tx, idSchema.parse(id));
    const offer = await offerLocked(
      tx,
      delivery,
      actor,
      partnerId ? idSchema.parse(partnerId) : undefined,
    );
    if (actor && !offer)
      conflict("There is no eligible offer for this delivery and partner.");
    if (actor && offer)
      await audit(tx, actor.id, "DELIVERY_OFFERED", "Delivery", delivery.id);
    return offer?.id;
  };
  return actor ? withActor(actor, work) : db.$transaction(work);
}

export function respondToOffer(actor: Actor, id: unknown, input: unknown) {
  assertRole(actor.role, ["DELIVERY_PERSON"]);
  const offerId = idSchema.parse(id);
  const decision = z.enum(["accept", "decline"]).parse(input);
  return withActor(actor, async (tx) => {
    const current =
      (await tx.deliveryAssignment.findFirst({
        where: { id: offerId, deliveryPartnerId: actor.id },
      })) ?? missing("Offer");
    const delivery = await lockDelivery(tx, current.deliveryId);
    const offer = await tx.deliveryAssignment.findUniqueOrThrow({
      where: { id: offerId },
    });
    if (
      (offer.status === "ACCEPTED" && decision === "accept") ||
      (offer.status === "DECLINED" && decision === "decline")
    )
      return;
    const now = new Date();
    if (
      offer.status !== "OFFERED" ||
      offer.expiresAt <= now ||
      delivery.status !== "OFFERED"
    )
      conflict("This offer is no longer available.");
    const profile = await tx.deliveryPersonProfile.findUniqueOrThrow({
      where: { userId: actor.id },
    });
    const user = await tx.user.findUniqueOrThrow({
      where: { id: actor.id },
      select: { status: true, role: true },
    });
    assertAccountAccess(user.status, user.role);
    if (
      decision === "accept" &&
      (profile.verificationStatus !== "VERIFIED" ||
        profile.availabilityStatus !== "AVAILABLE")
    )
      conflict("You must be verified and available.");
    if (
      decision === "accept" &&
      !(await candidates(tx, delivery, actor.id, offerId)).length
    )
      conflict(
        "Location or vehicle eligibility changed. Decline this offer or share a fresh location.",
      );
    await tx.deliveryAssignment.update({
      where: { id: offerId },
      data:
        decision === "accept"
          ? { status: "ACCEPTED", acceptedAt: now }
          : { status: "DECLINED", declinedAt: now },
    });
    if (decision === "accept") {
      await tx.deliveryPersonProfile.update({
        where: { userId: actor.id },
        data: { availabilityStatus: "BUSY" },
      });
      await deliveryStatus(tx, delivery, "ASSIGNED", actor, undefined, {
        assignedAt: now,
        currentDeliveryPartnerId: actor.id,
      });
      const order = await tx.order.findUniqueOrThrow({
        where: { id: delivery.orderId },
        select: { wholesalerId: true },
      });
      for (const userId of [delivery.shopkeeperId, order.wholesalerId])
        await notify(
          tx,
          userId,
          "DELIVERY_ASSIGNED",
          "Delivery partner assigned",
          delivery.deliveryNumber,
          "Delivery",
          delivery.id,
        );
    } else
      await deliveryStatus(
        tx,
        delivery,
        "PENDING_ASSIGNMENT",
        actor,
        "Offer declined",
      );
  });
}

export async function dispatchJobs() {
  const legacy = await db.order.findMany({
    where: { status: "READY_FOR_PICKUP", deliveryByOrder: { none: {} } },
    select: { id: true, checkoutId: true },
    take: 50,
  });
  for (const order of legacy)
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "CheckoutSession" WHERE id=${order.checkoutId}::uuid FOR UPDATE`;
      const current = await tx.order.findUnique({
        where: { id: order.id },
        select: { status: true },
      });
      if (current?.status === "READY_FOR_PICKUP")
        await ensureDelivery(tx, order.id);
    });
  const offers = await db.deliveryAssignment.findMany({
    where: { status: "OFFERED", expiresAt: { lte: new Date() } },
    take: 100,
  });
  for (const offer of offers)
    await db.$transaction(async (tx) => {
      const delivery = await lockDelivery(tx, offer.deliveryId);
      const expired = await tx.deliveryAssignment.updateMany({
        where: {
          id: offer.id,
          status: "OFFERED",
          expiresAt: { lte: new Date() },
        },
        data: { status: "EXPIRED" },
      });
      if (expired.count && delivery.status === "OFFERED")
        await deliveryStatus(
          tx,
          delivery,
          "PENDING_ASSIGNMENT",
          undefined,
          "Offer expired",
        );
    });
  const pending = await db.delivery.findMany({
    where: {
      status: "PENDING_ASSIGNMENT",
      order: { status: "READY_FOR_PICKUP" },
    },
    select: { id: true },
    orderBy: { readyAt: "asc" },
    take: 50,
  });
  let offered = 0;
  for (const row of pending) if (await offerDelivery(row.id)) offered++;
  const requestedDays = Number(
    process.env.DELIVERY_LOCATION_RETENTION_DAYS ?? 7,
  );
  const days =
    Number.isInteger(requestedDays) && requestedDays >= 1 && requestedDays <= 30
      ? requestedDays
      : 7;
  const cutoff = new Date(Date.now() - days * 86400_000);
  const oldLocations = await db.deliveryLocation.findMany({
    where: { receivedAt: { lt: cutoff } },
    select: { id: true },
    orderBy: { receivedAt: "asc" },
    take: 500,
  });
  const retained = await db.deliveryLocation.deleteMany({
    where: {
      id: { in: oldLocations.map((row) => row.id) },
      receivedAt: { lt: cutoff },
    },
  });
  return {
    offered,
    expiredOffers: offers.length,
    removedLocations: retained.count,
  };
}

export async function cancelPreparedDelivery(
  tx: Tx,
  orderId: string,
  actor: Actor,
  reason?: string,
) {
  const row = await tx.delivery.findUnique({
    where: { orderId },
    select: { id: true },
  });
  if (!row) return;
  const delivery = await lockDelivery(tx, row.id);
  if (delivery.pickedUpAt)
    conflict("Arrange a verified store return after pickup.");
  const now = new Date();
  await tx.deliveryAssignment.updateMany({
    where: { deliveryId: row.id, status: { in: ["ACCEPTED", "OFFERED"] } },
    data: { status: "CANCELLED", cancelledAt: now },
  });
  if (delivery.currentDeliveryPartnerId)
    await tx.deliveryPersonProfile.updateMany({
      where: {
        userId: delivery.currentDeliveryPartnerId,
        availabilityStatus: "BUSY",
      },
      data: { availabilityStatus: "AVAILABLE" },
    });
  await tx.deliveryVerification.updateMany({
    where: { deliveryId: row.id, verifiedAt: null, invalidatedAt: null },
    data: { invalidatedAt: now },
  });
  await deliveryStatus(tx, delivery, "CANCELLED", actor, reason, {
    cancelledAt: now,
  });
}

export function previewPayoutPolicy(input: unknown) {
  const { policy, pickupKm, deliveryKm, weightKg } = z
    .object({
      policy: policySchema,
      pickupKm: money,
      deliveryKm: money,
      weightKg: money,
    })
    .strict()
    .parse(input);
  if (decimal(policy.minimumPayout).gt(policy.maximumPayout))
    conflict("The payout minimum exceeds its maximum.");
  return payout(
    {
      basePayout: decimal(policy.basePayout),
      pickupDistanceRate: decimal(policy.pickupDistanceRate),
      deliveryDistanceRate: decimal(policy.deliveryDistanceRate),
      weightRate: decimal(policy.weightRate),
      minimumPayout: decimal(policy.minimumPayout),
      maximumPayout: decimal(policy.maximumPayout),
    },
    decimal(pickupKm),
    decimal(deliveryKm),
    decimal(weightKg).mul(1000),
  );
}
