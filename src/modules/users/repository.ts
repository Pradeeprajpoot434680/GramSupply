import { retryTransaction } from "@/lib/transaction";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import type { Prisma } from "@prisma/client";
import { assertAccountAccess, assertRole } from "./policy";
import type { Role } from "@/modules/auth/roles";

export type Actor = { id: string; role: Role };

export function withActor<T>(
  actor: Actor,
  work: (tx: Prisma.TransactionClient) => Promise<T>,
  options?: { retryDatabaseConflicts: true },
) {
  const run = async (tx: Prisma.TransactionClient) => {
    const [user] = await tx.$queryRaw<
      {
        role: Role;
        status: "ACTIVE" | "PENDING_VERIFICATION" | "SUSPENDED" | "INACTIVE";
      }[]
    >`
      SELECT "role"::text, "status"::text FROM "User" WHERE "id" = ${actor.id}::uuid FOR NO KEY UPDATE`;
    if (!user)
      throw new AppError("UNAUTHENTICATED", "Please sign in to continue.");
    assertAccountAccess(user.status, user.role);
    assertRole(user.role, [actor.role]);
    return work(tx);
  };
  return options?.retryDatabaseConflicts
    ? retryTransaction(run)
    : db.$transaction(run);
}

export async function refreshAddressOnboarding(
  tx: Prisma.TransactionClient,
  actor: Actor,
) {
  const hasAddress = !!(await tx.address.findFirst({
    where: { userId: actor.id },
    select: { id: true },
  }));
  if (actor.role === "SHOPKEEPER") {
    const profile = await tx.shopkeeperProfile.findUniqueOrThrow({
      where: { userId: actor.id },
      select: { shopName: true },
    });
    await tx.shopkeeperProfile.update({
      where: { userId: actor.id },
      data: { onboardingCompleted: hasAddress && !!profile.shopName },
    });
  }
  if (actor.role === "DELIVERY_PERSON") {
    const profile = await tx.deliveryPersonProfile.findUniqueOrThrow({
      where: { userId: actor.id },
      select: { vehicleType: true },
    });
    await tx.deliveryPersonProfile.update({
      where: { userId: actor.id },
      data: {
        onboardingCompleted: hasAddress && !!profile.vehicleType,
        ...(hasAddress ? {} : { availabilityStatus: "OFFLINE" }),
      },
    });
  }
}

export function shopkeeperProfile(userId: string) {
  return db.shopkeeperProfile.findUniqueOrThrow({ where: { userId } });
}

export function wholesalerProfile(userId: string) {
  return db.wholesalerProfile.findUniqueOrThrow({ where: { userId } });
}

export function deliveryProfile(userId: string) {
  return db.deliveryPersonProfile.findUniqueOrThrow({
    where: { userId },
    omit: { drivingLicenseNumber: true },
  });
}

export function privateProfile(actor: Actor) {
  switch (actor.role) {
    case "SHOPKEEPER":
      return shopkeeperProfile(actor.id);
    case "WHOLESALER":
      return wholesalerProfile(actor.id);
    case "DELIVERY_PERSON":
      return deliveryProfile(actor.id);
    case "ADMIN":
      return null;
  }
}

export async function countUsersByRole() {
  const counts = await db.user.groupBy({
    by: ["role"],
    _count: { _all: true },
  });
  return Object.fromEntries(
    counts.map(({ role, _count }) => [role, _count._all]),
  ) as Partial<Record<Role, number>>;
}
