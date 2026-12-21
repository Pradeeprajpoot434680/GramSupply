import { db } from "@/lib/db";
import { idSchema, invalid, missing } from "@/lib/trade";
import { assertRole } from "@/modules/users/policy";
import {
  refreshAddressOnboarding,
  withActor,
  type Actor,
} from "@/modules/users/repository";
import { addressSchema } from "@/modules/addresses/validation";
import { insertAddress, ownedAddress } from "@/modules/addresses/repository";
import { searchRadiusSchema } from "@/modules/users/validation";
import { coordinate } from "@/modules/stores/validation";
import { Prisma } from "@prisma/client";
import { z } from "zod";

const coordinates = z
  .object({ latitude: coordinate(90), longitude: coordinate(180) })
  .strict();
export type Location = { latitude: number; longitude: number; radius: number };
export async function marketplaceLocation(
  userId: string,
  tx: Prisma.TransactionClient = db,
) {
  const profile = await tx.shopkeeperProfile.findUniqueOrThrow({
    where: { userId },
    select: { selectedAddress: true, preferredSearchRadiusKm: true },
  });
  const address =
    profile.selectedAddress?.userId === userId
      ? profile.selectedAddress
      : await tx.address.findFirst({ where: { userId, isDefault: true } });
  const radius = profile.preferredSearchRadiusKm;
  const point: Location | null =
    address?.latitude != null && address.longitude != null
      ? { latitude: address.latitude, longitude: address.longitude, radius }
      : null;
  return { address, radius, point };
}
export function marketGeo(point: Location | null) {
  return point
    ? Prisma.sql`public.gramsupply_eligible_stores(${point.longitude}::float8,${point.latitude}::float8,${point.radius}::float8)`
    : Prisma.sql`(SELECT NULL::uuid AS id,NULL::float8 AS "distanceKm" WHERE false)`;
}
export async function saveMarketplaceLocation(actor: Actor, input: unknown) {
  assertRole(actor.role, ["SHOPKEEPER"]);
  const radius = searchRadiusSchema.optional();
  const data = z
    .discriminatedUnion("mode", [
      z
        .object({ mode: z.literal("select"), addressId: idSchema, radius })
        .strict(),
      z
        .object({
          mode: z.literal("pin"),
          addressId: idSchema,
          coordinates,
          radius,
        })
        .strict(),
      z
        .object({ mode: z.literal("create"), address: addressSchema, radius })
        .strict(),
    ])
    .parse(input);
  return withActor(actor, async (tx) => {
    const address =
      data.mode === "create"
        ? await insertAddress(tx, actor.id, data.address)
        : await ownedAddress(tx, actor.id, data.addressId);
    if (data.mode === "pin")
      await tx.address.update({
        where: { id: address.id, userId: actor.id },
        data: data.coordinates,
      });
    else if (address.latitude === null || address.longitude === null)
      invalid("Set the address pin before selecting it.");
    await tx.shopkeeperProfile.update({
      where: { userId: actor.id },
      data: {
        selectedAddressId: address.id,
        preferredSearchRadiusKm: data.radius,
      },
    });
    if (data.mode === "create") {
      await refreshAddressOnboarding(tx, actor);
    }
    return address.id;
  });
}
export async function setMarketplaceRadius(actor: Actor, input: unknown) {
  assertRole(actor.role, ["SHOPKEEPER"]);
  const radius = searchRadiusSchema.parse(input);
  await withActor(actor, async (tx) => {
    const result = await tx.shopkeeperProfile.updateMany({
      where: { userId: actor.id },
      data: { preferredSearchRadiusKm: radius },
    });
    if (!result.count) missing("Shopkeeper profile");
  });
}
