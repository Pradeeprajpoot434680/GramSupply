import { db } from "@/lib/db";
import {
  idSchema,
  missing,
  pageQuery,
  pagination,
  queryValue,
  type Query,
} from "@/lib/trade";
import { Prisma, StoreStatus, VerificationStatus } from "@prisma/client";
import { z } from "zod";

export async function ownedStore(
  ownerId: string,
  id: unknown,
  tx: Prisma.TransactionClient = db,
  lock = false,
) {
  const storeId = idSchema.parse(id);
  if (lock)
    await tx.$queryRaw`SELECT id FROM "Store" WHERE id = ${storeId}::uuid AND "ownerId" = ${ownerId}::uuid FOR UPDATE`;
  const store = await tx.store.findUnique({
    where: { id: storeId, ownerId },
    include: { hours: { orderBy: { dayOfWeek: "asc" } } },
  });
  return store ?? missing("Store");
}
export async function adminStore(id: unknown) {
  return (
    (await db.store.findUnique({
      where: { id: idSchema.parse(id) },
      include: {
        hours: { orderBy: { dayOfWeek: "asc" } },
        owner: {
          select: {
            id: true,
            name: true,
            status: true,
            wholesaler: {
              select: { verificationStatus: true, onboardingCompleted: true },
            },
          },
        },
      },
    })) ?? missing("Store")
  );
}

export async function listStores(query: Query, ownerId?: string) {
  const { q, page, pageSize, skip } = pageQuery(query);
  const status = z
    .enum(StoreStatus)
    .safeParse(queryValue(query, "status")).data;
  const verificationStatus = z
    .enum(VerificationStatus)
    .safeParse(queryValue(query, "verification")).data;
  const where = {
    ownerId,
    status,
    verificationStatus,
    ...(q
      ? {
          OR: [
            { name: { contains: q, mode: "insensitive" as const } },
            { district: { contains: q, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };
  const [items, total] = await Promise.all([
    db.store.findMany({
      where,
      skip,
      take: pageSize,
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      include: { _count: { select: { products: true } } },
    }),
    db.store.count({ where }),
  ]);
  const ids = items.map((item) => item.id);
  const low = ids.length
    ? await db.$queryRaw<{ storeId: string; count: number }[]>`
    SELECT "storeId", count(*)::int AS count FROM "StoreProduct"
    WHERE "storeId" IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))})
      AND "status" IN ('ACTIVE','OUT_OF_STOCK') AND "availableStock"-"reservedStock" BETWEEN 1 AND "lowStockThreshold"
    GROUP BY "storeId"`
    : [];
  const counts = new Map(low.map((item) => [item.storeId, item.count]));
  return {
    items: items.map((item) => ({
      ...item,
      lowStock: counts.get(item.id) ?? 0,
    })),
    pagination: pagination(page, pageSize, total),
  };
}
