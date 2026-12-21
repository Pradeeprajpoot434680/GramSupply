import {
  commitStorageUpload,
  queueStorageDeletion,
} from "@/modules/storage/intents";
import { rateLimit } from "@/lib/rate-limit";
import { randomUUID } from "node:crypto";
import { VehicleType } from "@prisma/client";
import { z } from "zod";
import { conflict, idSchema, missing } from "@/lib/trade";
import { audit } from "@/modules/audit/service";
import { notify } from "@/modules/notifications/service";
import {
  cleanup,
  requestStorage,
  stageStorageUpload,
  validateImage,
} from "@/modules/storage/service";
import { assertRole } from "@/modules/users/policy";
import { withActor, type Actor } from "@/modules/users/repository";
import { decimal } from "@/modules/finance/ledger";

export const documentTypes = [
  "profile",
  "identity",
  "licence",
  "registration",
  "vehicle",
] as const;
const kindOf = (value: unknown) =>
  `delivery-document-${z.enum(documentTypes).parse(value)}`;
export async function submitDocument(actor: Actor, type: unknown, file: File) {
  assertRole(actor.role, ["DELIVERY_PERSON"]);
  const kind = kindOf(type);
  await rateLimit("delivery.documents", actor.id, 20, 3600);
  const id = randomUUID();
  const storagePath = `delivery-verification/${actor.id}/${id}.webp`;
  await stageStorageUpload(storagePath, await validateImage(file));
  let previous: string[];
  try {
    previous = await withActor(actor, async (tx) => {
      const profile = await tx.deliveryPersonProfile.findUniqueOrThrow({
        where: { userId: actor.id },
      });
      if (
        profile.availabilityStatus === "BUSY" ||
        profile.verificationStatus === "SUSPENDED"
      )
        conflict(
          "Documents cannot be changed during an active delivery or suspension.",
        );
      const old = await tx.tradeImage.findMany({
        where: { kind, resourceId: actor.id },
      });
      await tx.tradeImage.deleteMany({ where: { kind, resourceId: actor.id } });
      await tx.tradeImage.create({
        data: { id, kind, resourceId: actor.id, storagePath },
      });
      await tx.deliveryPersonProfile.update({
        where: { userId: actor.id },
        data: { verificationStatus: "PENDING", availabilityStatus: "OFFLINE" },
      });
      await commitStorageUpload(tx, storagePath);
      const paths = old.map((row) => row.storagePath);
      await queueStorageDeletion(tx, paths);
      return paths;
    });
  } catch (error) {
    await cleanup(storagePath);
    throw error;
  }
  await Promise.all(previous.map(cleanup));
}

export async function readDocument(actor: Actor, input: unknown) {
  assertRole(actor.role, ["DELIVERY_PERSON", "ADMIN"]);
  const id = idSchema.parse(input);
  const asset = await withActor(actor, async (tx) => {
    const row =
      (await tx.tradeImage.findFirst({
        where: {
          id,
          kind: { startsWith: "delivery-document-" },
          ...(actor.role === "DELIVERY_PERSON" ? { resourceId: actor.id } : {}),
        },
      })) ?? missing("Document");
    if (actor.role === "ADMIN")
      await audit(tx, actor.id, "DELIVERY_DOCUMENT_ACCESSED", "TradeImage", id);
    return row;
  });
  return requestStorage("GET", asset.storagePath);
}

export function requestVerification(actor: Actor) {
  assertRole(actor.role, ["DELIVERY_PERSON"]);
  return withActor(actor, async (tx) => {
    const profile = await tx.deliveryPersonProfile.findUniqueOrThrow({
      where: { userId: actor.id },
    });
    if (
      !profile.onboardingCompleted ||
      !profile.vehicleType ||
      profile.availabilityStatus === "BUSY" ||
      profile.verificationStatus === "SUSPENDED"
    )
      conflict(
        "Complete the profile and vehicle information before requesting verification.",
      );
    const required = [
      kindOf("identity"),
      kindOf("profile"),
      kindOf("vehicle"),
      ...(profile.vehicleType === "BICYCLE"
        ? []
        : [kindOf("licence"), kindOf("registration")]),
    ];
    const count = await tx.tradeImage.count({
      where: { kind: { in: required }, resourceId: actor.id },
    });
    if (count !== required.length)
      conflict("Upload all required verification images first.");
    await tx.deliveryPersonProfile.update({
      where: { userId: actor.id },
      data: {
        verificationStatus: "UNDER_REVIEW",
        availabilityStatus: "OFFLINE",
      },
    });
  });
}
export function reviewPartner(actor: Actor, input: unknown) {
  assertRole(actor.role, ["ADMIN"]);
  const { partnerId, decision, reason } = z
    .object({
      partnerId: idSchema,
      decision: z.enum(["VERIFIED", "REJECTED", "SUSPENDED"]),
      reason: z.string().trim().max(500).optional(),
    })
    .strict()
    .parse(input);
  if (decision !== "VERIFIED" && !reason)
    conflict("Enter a reason for this decision.");
  return withActor(actor, async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id=${partnerId}::uuid FOR NO KEY UPDATE`;
    const profile =
      (await tx.deliveryPersonProfile.findUnique({
        where: { userId: partnerId },
      })) ?? missing("Delivery partner");
    if (
      profile.availabilityStatus === "BUSY" ||
      (await tx.deliveryAssignment.findFirst({
        where: { deliveryPartnerId: partnerId, status: "ACCEPTED" },
      }))
    )
      conflict("Resolve the active delivery before changing verification.");
    if (
      decision === "VERIFIED" &&
      (!profile.onboardingCompleted ||
        !profile.vehicleType ||
        profile.verificationStatus !== "UNDER_REVIEW")
    )
      conflict(
        "The partner must submit a complete verification request first.",
      );
    await tx.deliveryPersonProfile.update({
      where: { userId: partnerId },
      data: {
        verificationStatus: decision,
        rejectionReason: reason || null,
        availabilityStatus: "OFFLINE",
        currentLatitude: null,
        currentLongitude: null,
        locationUpdatedAt: null,
      },
    });
    if (decision === "VERIFIED")
      await tx.user.updateMany({
        where: { id: partnerId, status: "PENDING_VERIFICATION" },
        data: { status: "ACTIVE" },
      });
    await audit(
      tx,
      actor.id,
      `DELIVERY_PARTNER_${decision}`,
      "User",
      partnerId,
      { reason: reason ?? null },
    );
    await notify(
      tx,
      partnerId,
      "DELIVERY_VERIFICATION",
      "Delivery verification updated",
      decision.toLowerCase(),
      "User",
      partnerId,
    );
  });
}

const dimension = z
  .string()
  .regex(/^\d{1,9}(?:\.\d{1,3})?$/)
  .refine((value) => decimal(value).gt(0));
export function configureVehicle(actor: Actor, input: unknown) {
  assertRole(actor.role, ["DELIVERY_PERSON", "ADMIN"]);
  const data = z
    .object({
      partnerId: idSchema.optional(),
      vehicleType: z.enum(VehicleType),
      vehicleNumber: z.string().trim().max(32).optional(),
      serviceRadiusKm: z.coerce.number().int().min(1).max(100),
      maximumLoadKg: dimension.optional(),
      maximumLoadVolumeCm3: dimension.optional(),
    })
    .strict()
    .parse(input);
  const userId =
    actor.role === "ADMIN" ? idSchema.parse(data.partnerId) : actor.id;
  return withActor(actor, async (tx) => {
    if (actor.role === "ADMIN")
      await tx.$queryRaw`SELECT id FROM "User" WHERE id=${userId}::uuid FOR NO KEY UPDATE`;
    const before =
      (await tx.deliveryPersonProfile.findUnique({ where: { userId } })) ??
      missing("Delivery partner");
    if (
      before.availabilityStatus === "BUSY" ||
      before.verificationStatus === "SUSPENDED"
    )
      conflict("Vehicle changes are unavailable for this partner.");
    const changed =
      before.vehicleType !== data.vehicleType ||
      (data.vehicleNumber ?? null) !== before.vehicleNumber;
    await tx.deliveryPersonProfile.update({
      where: { userId },
      data: {
        vehicleType: data.vehicleType,
        vehicleNumber: data.vehicleNumber || null,
        serviceRadiusKm: data.serviceRadiusKm,
        maximumLoadKg:
          actor.role === "ADMIN"
            ? (data.maximumLoadKg ?? null)
            : changed
              ? null
              : undefined,
        maximumLoadVolumeCm3:
          actor.role === "ADMIN"
            ? (data.maximumLoadVolumeCm3 ?? null)
            : changed
              ? null
              : undefined,
        ...(changed
          ? { verificationStatus: "PENDING", availabilityStatus: "OFFLINE" }
          : {}),
      },
    });
    if (actor.role === "ADMIN")
      await audit(tx, actor.id, "DELIVERY_VEHICLE_UPDATED", "User", userId);
  });
}
