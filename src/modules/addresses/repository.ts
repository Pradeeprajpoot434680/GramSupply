import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import type { Prisma } from "@prisma/client";
import type { AddressInput } from "./validation";

export function defaultAddress(userId: string) {
  return db.address.findFirst({
    where: { userId, isDefault: true },
    select: { label: true, village: true, city: true, district: true },
  });
}

export function listAddresses(userId: string) {
  return db.address.findMany({
    where: { userId },
    orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }, { id: "asc" }],
  });
}

export async function ownedAddress(
  tx: Prisma.TransactionClient,
  userId: string,
  id: string,
) {
  const address = await tx.address.findUnique({ where: { id, userId } });
  if (!address)
    throw new AppError("NOT_FOUND", "This address could not be found.");
  return address;
}

export async function insertAddress(
  tx: Prisma.TransactionClient,
  userId: string,
  input: AddressInput,
) {
  const hasDefault = await tx.address.findFirst({
    where: { userId, isDefault: true },
    select: { id: true },
  });
  return tx.address.create({
    data: { ...input, userId, isDefault: !hasDefault },
  });
}

export async function selectDefault(
  tx: Prisma.TransactionClient,
  userId: string,
  id: string,
) {
  await tx.address.updateMany({
    where: { userId, isDefault: true, id: { not: id } },
    data: { isDefault: false },
  });
  return tx.address.update({
    where: { id, userId },
    data: { isDefault: true },
  });
}
