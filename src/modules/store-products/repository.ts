import { db } from "@/lib/db";
import {
  idSchema,
  missing,
  pageQuery,
  pagination,
  queryValue,
  type Query,
} from "@/lib/trade";
import {
  activeCategoryIds,
  productRelations,
  productSearch,
} from "@/modules/catalog/repository";
import { ownedStore } from "@/modules/stores/repository";
import { Prisma, StoreProductStatus } from "@prisma/client";
import { z } from "zod";

export async function storeListing(
  storeId: string,
  listingId: unknown,
  tx: Prisma.TransactionClient = db,
  lock = false,
) {
  const id = idSchema.parse(listingId);
  if (lock)
    await tx.$queryRaw`SELECT id FROM "StoreProduct" WHERE id = ${id}::uuid AND "storeId" = ${storeId}::uuid FOR UPDATE`;
  return (
    (await tx.storeProduct.findUnique({
      where: { id, storeId },
      include: { product: { include: productRelations } },
    })) ?? missing("Listing")
  );
}
export async function listListings(
  ownerId: string,
  storeId: string,
  query: Query,
) {
  await ownedStore(ownerId, storeId);
  const { q, page, pageSize, skip } = pageQuery(query);
  const stock = queryValue(query, "stock");
  const status = z
    .enum(StoreProductStatus)
    .safeParse(queryValue(query, "status")).data;
  const categoryId = idSchema.safeParse(queryValue(query, "category")).data;
  const brandId = idSchema.safeParse(queryValue(query, "brand")).data;
  const where: Prisma.StoreProductWhereInput = {
    storeId,
    status,
    ...(q
      ? {
          OR: [
            { product: productSearch(q) },
            { sellerSku: { contains: q, mode: "insensitive" } },
          ],
        }
      : {}),
    product: { categoryId, brandId },
    sellableStock:
      stock === "out"
        ? 0
        : stock === "low"
          ? { gt: 0, lte: db.storeProduct.fields.lowStockThreshold }
          : stock === "in"
            ? { gt: db.storeProduct.fields.lowStockThreshold }
            : undefined,
  };
  const sort = queryValue(query, "sort");
  const order: Prisma.StoreProductOrderByWithRelationInput =
    sort === "price-asc"
      ? { sellingPrice: "asc" }
      : sort === "price-desc"
        ? { sellingPrice: "desc" }
        : { createdAt: sort === "oldest" ? "asc" : "desc" };
  const [items, total] = await Promise.all([
    db.storeProduct.findMany({
      where,
      skip,
      take: pageSize,
      orderBy: [order, { id: "asc" }],
      include: { product: { include: productRelations } },
    }),
    db.storeProduct.count({ where }),
  ]);
  return { items, pagination: pagination(page, pageSize, total) };
}
export async function inventorySummary(ownerId: string, storeId?: string) {
  const [row] = await db.$queryRaw<
    {
      total: number;
      active: number;
      sellable: bigint;
      low: number;
      out: number;
      value: Prisma.Decimal;
    }[]
  >`
    SELECT count(*)::int AS total,
      count(*) FILTER (WHERE sp.status='ACTIVE' AND sp."sellableStock" > 0 AND p."isActive")::int AS active,
      COALESCE(sum(sp."sellableStock"),0)::bigint AS sellable,
      count(*) FILTER (WHERE sp.status IN ('ACTIVE','OUT_OF_STOCK') AND sp."sellableStock" BETWEEN 1 AND sp."lowStockThreshold")::int AS low,
      count(*) FILTER (WHERE sp.status IN ('ACTIVE','OUT_OF_STOCK') AND sp."sellableStock" = 0)::int AS out,
      COALESCE(sum(sp."sellingPrice" * sp."sellableStock"),0)::numeric AS value
    FROM "StoreProduct" sp JOIN "Store" s ON s.id=sp."storeId"
      JOIN "MasterProduct" p ON p.id=sp."productId"
    WHERE s."ownerId" = ${ownerId}::uuid ${storeId ? Prisma.sql`AND s.id = ${storeId}::uuid` : Prisma.empty}`;
  return row;
}

// Phase 3 can reuse this query after selecting a store with the PostGIS repository.
export async function marketplaceListings(storeId: string, query: Query = {}) {
  const { page, pageSize, skip, q } = pageQuery(query);
  const where: Prisma.StoreProductWhereInput = {
    storeId: idSchema.parse(storeId),
    status: "ACTIVE",
    sellableStock: { gte: db.storeProduct.fields.minimumOrderQuantity },
    store: {
      status: "ACTIVE",
      verificationStatus: "VERIFIED",
      owner: {
        role: "WHOLESALER",
        status: "ACTIVE",
        wholesaler: { verificationStatus: "VERIFIED" },
      },
    },
    product: {
      ...productSearch(q),
      isActive: true,
      categoryId: { in: await activeCategoryIds() },
      AND: [{ OR: [{ brandId: null }, { brand: { isActive: true } }] }],
    },
  };
  const [items, total] = await Promise.all([
    db.storeProduct.findMany({
      where,
      skip,
      take: pageSize,
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      select: {
        id: true,
        productId: true,
        sellingPrice: true,
        deliveryCost: true,
        sellableStock: true,
        minimumOrderQuantity: true,
        maximumOrderQuantity: true,
        product: {
          select: {
            name: true,
            sku: true,
            baseUnit: true,
            unitQuantity: true,
            packagingType: true,
            unitsPerPackage: true,
          },
        },
      },
    }),
    db.storeProduct.count({ where }),
  ]);
  return { items, pagination: pagination(page, pageSize, total) };
}
