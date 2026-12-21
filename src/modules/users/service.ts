import { createCipheriv, createHmac, randomBytes } from "node:crypto";
import { authSecret } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { assertRole } from "./policy";
import { withActor, refreshAddressOnboarding, type Actor } from "./repository";
import {
  availabilitySchema,
  contactSchema,
  deliverySchema,
  searchRadiusSchema,
  shopkeeperSchema,
  wholesalerSchema,
} from "./validation";

function encryptLicense(value: string) {
  const key = createHmac("sha256", authSecret())
    .update("gramsupply-license-v1")
    .digest();
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, nonce);
  const ciphertext = Buffer.concat([
    cipher.update(value, "utf8"),
    cipher.final(),
  ]);
  return [nonce, cipher.getAuthTag(), ciphertext]
    .map((part) => part.toString("base64url"))
    .join(".");
}

export function updateProfile(actor: Actor, input: unknown) {
  return withActor(actor, async (tx) => {
    const where = { userId: actor.id };
    const userWhere = { id: actor.id };
    switch (actor.role) {
      case "SHOPKEEPER": {
        const { name, phone, ...data } = shopkeeperSchema.parse(input);
        await tx.user.update({ where: userWhere, data: { name, phone } });
        await tx.shopkeeperProfile.update({ where, data });
        await refreshAddressOnboarding(tx, actor);
        break;
      }
      case "WHOLESALER": {
        const { name, phone, ...data } = wholesalerSchema.parse(input);
        await tx.user.update({ where: userWhere, data: { name, phone } });
        await tx.wholesalerProfile.update({
          where,
          data: { ...data, onboardingCompleted: true },
        });
        break;
      }
      case "DELIVERY_PERSON": {
        const { name, phone, drivingLicenseNumber, removeLicense, ...data } =
          deliverySchema.parse(input);
        await tx.user.update({ where: userWhere, data: { name, phone } });
        const previous = await tx.deliveryPersonProfile.findUniqueOrThrow({
          where,
        });
        const changed =
          data.vehicleType !== previous.vehicleType ||
          data.vehicleNumber !== previous.vehicleNumber ||
          !!drivingLicenseNumber ||
          removeLicense;
        if (changed && previous.availabilityStatus === "BUSY")
          throw new AppError(
            "CONFLICT",
            "Finish the active delivery before changing vehicles.",
          );
        if (changed && previous.verificationStatus === "SUSPENDED")
          throw new AppError(
            "FORBIDDEN",
            "Vehicle changes require an administrator review.",
          );
        const drivingLicense = drivingLicenseNumber
          ? encryptLicense(drivingLicenseNumber)
          : removeLicense
            ? null
            : undefined;
        await tx.deliveryPersonProfile.update({
          where,
          data: { ...data, drivingLicenseNumber: drivingLicense },
        });
        await refreshAddressOnboarding(tx, actor);
        break;
      }
      case "ADMIN":
        await tx.user.update({
          where: userWhere,
          data: contactSchema.parse(input),
        });
    }
  });
}

export function updateRadius(actor: Actor, input: unknown) {
  assertRole(actor.role, ["SHOPKEEPER"]);
  const preferredSearchRadiusKm = searchRadiusSchema.parse(input);
  return withActor(actor, (tx) =>
    tx.shopkeeperProfile.update({
      where: { userId: actor.id },
      data: { preferredSearchRadiusKm },
    }),
  );
}

export function updateAvailability(actor: Actor, input: unknown) {
  assertRole(actor.role, ["DELIVERY_PERSON"]);
  const availabilityStatus = availabilitySchema.parse(input);
  return withActor(actor, async (tx) => {
    const { count } = await tx.deliveryPersonProfile.updateMany({
      where: {
        userId: actor.id,
        availabilityStatus: { not: "BUSY" },
        ...(availabilityStatus === "AVAILABLE"
          ? {
              verificationStatus: "VERIFIED",
              onboardingCompleted: true,
              user: { status: "ACTIVE" },
            }
          : {}),
      },
      data: {
        availabilityStatus,
        ...(availabilityStatus === "OFFLINE"
          ? {
              currentLatitude: null,
              currentLongitude: null,
              locationUpdatedAt: null,
            }
          : {}),
      },
    });
    if (!count)
      throw new AppError(
        "FORBIDDEN",
        "Going online requires an active, verified account and completed onboarding. Busy partners cannot change availability.",
      );
  });
}
