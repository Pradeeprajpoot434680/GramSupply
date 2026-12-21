import { commitStorageUpload } from "@/modules/storage/intents";
import { rateLimit } from "@/lib/rate-limit";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { db } from "@/lib/db";
import { conflict, idSchema, missing, optionalText } from "@/lib/trade";
import { audit } from "@/modules/audit/service";
import {
  cleanup,
  requestStorage,
  stageStorageUpload,
  validateImage,
} from "@/modules/storage/service";
import { assertRole } from "@/modules/users/policy";
import { withActor, type Actor } from "@/modules/users/repository";
import { lockDelivery } from "./dispatch";

const proofTypes = z.enum(["PICKUP_PHOTO", "DELIVERY_PHOTO", "RETURN_PHOTO"]);
const stages = {
  PICKUP_PHOTO: ["ARRIVED_AT_PICKUP", "PICKED_UP"],
  DELIVERY_PHOTO: ["ARRIVED_AT_DROPOFF"],
  RETURN_PHOTO: ["RETURNING_TO_STORE"],
};
export async function uploadDeliveryProof(
  actor: Actor,
  id: unknown,
  input: unknown,
  file: File,
  notes: unknown,
) {
  assertRole(actor.role, ["DELIVERY_PERSON"]);
  const deliveryId = idSchema.parse(id),
    proofType = proofTypes.parse(input);
  const details = optionalText(300).parse(notes);
  const scoped = await db.delivery.findFirst({
    where: { id: deliveryId, currentDeliveryPartnerId: actor.id },
    select: { status: true },
  });
  if (!scoped || !stages[proofType].includes(scoped.status))
    missing("Active delivery handover");
  await rateLimit("delivery.proof", actor.id, 20, 3600);
  const proofId = randomUUID();
  const storageReference = `delivery-proof/${deliveryId}/${proofId}.webp`;
  await stageStorageUpload(storageReference, await validateImage(file));
  try {
    await withActor(actor, async (tx) => {
      const shipment = await lockDelivery(tx, deliveryId);
      if (
        shipment.currentDeliveryPartnerId !== actor.id ||
        !stages[proofType].includes(shipment.status)
      )
        missing("Active delivery handover");
      const existing = await tx.deliveryProof.findFirst({
        where: { deliveryId, proofType, uploadedById: actor.id },
        select: { id: true },
      });
      if (existing) conflict("This handover already has a photo.");
      await tx.deliveryProof.create({
        data: {
          id: proofId,
          deliveryId,
          proofType,
          storageReference,
          uploadedById: actor.id,
          notes: details,
        },
      });
      await commitStorageUpload(tx, storageReference);
    });
  } catch (error) {
    await cleanup(storageReference);
    throw error;
  }
}

export async function readDeliveryProof(actor: Actor, rawId: unknown) {
  const id = idSchema.parse(rawId);
  const row = await withActor(actor, async (tx) => {
    const proof =
      (await tx.deliveryProof.findUnique({
        where: { id },
        include: {
          delivery: {
            select: {
              shopkeeperId: true,
              status: true,
              currentDeliveryPartnerId: true,
              store: { select: { ownerId: true } },
            },
          },
        },
      })) ?? missing("Delivery proof");
    const d = proof.delivery;
    const permitted =
      actor.role === "ADMIN" ||
      (actor.role === "DELIVERY_PERSON" &&
        (d.currentDeliveryPartnerId === actor.id ||
          proof.uploadedById === actor.id)) ||
      (actor.role === "WHOLESALER" &&
        d.store.ownerId === actor.id &&
        ["PICKUP_PHOTO", "RETURN_PHOTO"].includes(proof.proofType)) ||
      (actor.role === "SHOPKEEPER" &&
        d.shopkeeperId === actor.id &&
        d.status === "DELIVERED" &&
        proof.proofType === "DELIVERY_PHOTO");
    if (!permitted || !proof.storageReference) missing("Delivery proof");
    if (actor.role === "ADMIN")
      await audit(tx, actor.id, "DELIVERY_PROOF_ACCESSED", "DeliveryProof", id);
    return proof.storageReference;
  });
  return requestStorage("GET", row);
}
