import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import {
  idSchema,
  pageQuery,
  pagination,
  queryValue,
  type Query,
} from "@/lib/trade";

export const productRelations = {
  category: { select: { name: true, isActive: true } },
  brand: { select: { name: true, isActive: true } },
  images: {
    select: { imageUrl: true, altText: true, isPrimary: true },
    take: 1,
    orderBy: [{ isPrimary: "desc" }, { displayOrder: "asc" }],
  },
  deliveryCost: true,
} satisfies Prisma.MasterProductInclude;

export function productSearch(q: string): Prisma.MasterProductWhereInput {
  return q
    ? {
        OR: [
          { name: { contains: q, mode: "insensitive" } },
          { sku: { contains: q, mode: "insensitive" } },
          { barcode: { contains: q } },
        ],
      }
    : {};
}
export async function activeCategoryIds(tx: Prisma.TransactionClient = db) {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    WITH RECURSIVE active AS (
      SELECT id FROM "Category" WHERE "parentId" IS NULL AND "isActive"
      UNION SELECT c.id FROM "Category" c JOIN active p ON c."parentId"=p.id WHERE c."isActive"
    ) SELECT id FROM active`;
  return rows.map((row) => row.id);
}
export async function catalog(query: Query, admin = false, storeId?: string) {
  const { q, page, pageSize, skip } = pageQuery(query);
  const categoryId = idSchema.safeParse(queryValue(query, "category")).data;
  const brandId = idSchema.safeParse(queryValue(query, "brand")).data;
  const activeIds = admin ? undefined : await activeCategoryIds();
  const where: Prisma.MasterProductWhereInput = {
    AND: [
      productSearch(q),
      { categoryId, brandId },
      admin
        ? {}
        : {
            isActive: true,
            categoryId: { in: activeIds },
            OR: [{ brandId: null }, { brand: { isActive: true } }],
          },
    ],
  };
  const order = queryValue(query, "sort") === "oldest" ? "asc" : "desc";
  const [items, total] = await Promise.all([
    db.masterProduct.findMany({
      where,
      skip,
      take: pageSize,
      orderBy: [{ createdAt: order }, { id: "asc" }],
      include: {
        ...productRelations,
        _count: {
          select: { listings: storeId ? { where: { storeId } } : true },
        },
      },
    }),
    db.masterProduct.count({ where }),
  ]);
  return { items, pagination: pagination(page, pageSize, total) };
}
export async function catalogOptions(admin = false) {
  const [categories, brands] = await Promise.all([
    db.category.findMany({
      where: admin ? {} : { id: { in: await activeCategoryIds() } },
      orderBy: [{ displayOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true },
    }),
    db.brand.findMany({
      where: admin ? {} : { isActive: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
  ]);
  return { categories, brands };
}
