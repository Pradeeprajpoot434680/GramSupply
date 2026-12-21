import { Prisma, PackagingType } from "@prisma/client";
import { db } from "@/lib/db";
import {
  idSchema,
  integer,
  money,
  pageQuery,
  pagination,
  queryValue,
  type Query,
} from "@/lib/trade";
import { cachedCategories } from "@/modules/cache/catalog";
import { marketGeo, type Location } from "./location";

const listingSelect = {
  id: true,
  productId: true,
  sellingPrice: true,
  deliveryCost: true,
  sellableStock: true,
  minimumOrderQuantity: true,
  maximumOrderQuantity: true,
  lowStockThreshold: true,
  status: true,
  store: {
    select: {
      id: true,
      name: true,
      slug: true,
      minimumOrderAmount: true,
      status: true,
      verificationStatus: true,
    },
  },
  product: {
    select: {
      id: true,
      name: true,
      sku: true,
      barcode: true,
      description: true,
      isActive: true,
      baseUnit: true,
      unitQuantity: true,
      packagingType: true,
      unitsPerPackage: true,
      netWeightGrams: true,
      grossWeightGrams: true,
      hsnCode: true,
      taxRate: true,
      lengthCm: true,
      widthCm: true,
      heightCm: true,
      mrp: true,
      categoryId: true,
      category: { select: { name: true, slug: true } },
      brand: { select: { name: true, isActive: true } },
      images: {
        select: { imageUrl: true, altText: true },
        orderBy: [{ isPrimary: "desc" }, { displayOrder: "asc" }],
      },
    },
  },
} satisfies Prisma.StoreProductSelect;
export type MarketListing = Prisma.StoreProductGetPayload<{
  select: typeof listingSelect;
}>;
export type MarketOffer = MarketListing & { distanceKm: number };
export const marketProjection = listingSelect;

type MarketCategory = {
  id: string;
  name: string;
  slug: string;
  imageUrl: string | null;
  parentId: string | null;
};
const activeCategories = Prisma.sql`WITH RECURSIVE active_categories AS (
  SELECT id FROM "Category" WHERE "parentId" IS NULL AND "isActive"
  UNION SELECT c.id FROM "Category" c JOIN active_categories a ON c."parentId"=a.id WHERE c."isActive"
)`;

function activeListings(point: Location) {
  return Prisma.sql`${activeCategories}, nearby AS (SELECT * FROM ${marketGeo(point)} AS g)`;
}

export function marketCategories() {
  return cachedCategories(
    () =>
      db.$queryRaw<MarketCategory[]>`${activeCategories}
      SELECT c.id,c.name,c.slug,c."imageUrl",c."parentId"
      FROM "Category" c JOIN active_categories a ON a.id=c.id
      ORDER BY c."displayOrder",c.name`,
  );
}
export async function marketCategoryIsVisible(id: string) {
  const [row] = await db.$queryRaw<{ visible: boolean }[]>`${activeCategories}
    SELECT EXISTS(SELECT 1 FROM active_categories WHERE id=${id}::uuid) AS visible`;
  return row.visible;
}
const listingJoin = Prisma.sql`
  FROM "StoreProduct" sp JOIN nearby n ON n.id=sp."storeId"
  JOIN "MasterProduct" p ON p.id=sp."productId"
  JOIN active_categories ac ON ac.id=p."categoryId"
  JOIN "Category" c ON c.id=p."categoryId"
  LEFT JOIN "Brand" b ON b.id=p."brandId"
`;
const sellable = Prisma.sql`p."isActive" AND (b.id IS NULL OR b."isActive") AND sp.status='ACTIVE' AND sp."sellableStock">=sp."minimumOrderQuantity"`;
const escaped = (value: string) => value.replace(/[\\%_]/g, "\\$&");
export async function marketProducts(
  point: Location | null,
  query: Query = {},
  scope: {
    storeId?: string;
    productId?: string;
    listingId?: string;
    exclude?: string;
    listingIds?: string[];
  } = {},
  tx: Prisma.TransactionClient = db,
) {
  const { page, pageSize, skip, q } = pageQuery(query);
  if (!point || scope.listingIds?.length === 0)
    return {
      items: [] as MarketOffer[],
      pagination: pagination(page, pageSize, 0),
      storeCount: 0,
    };
  const storeId =
    scope.storeId ?? idSchema.safeParse(queryValue(query, "store")).data;
  const brandId = idSchema.safeParse(queryValue(query, "brand")).data;
  const category = queryValue(query, "category");
  const low = queryValue(query, "availability") === "low";
  const pack = Object.values(PackagingType).find(
    (value) => value === queryValue(query, "pack"),
  );
  const min = money.safeParse(queryValue(query, "min")).data;
  const max = money.safeParse(queryValue(query, "max")).data;
  const quantity = integer(1).safeParse(queryValue(query, "packages")).data;
  const orderLimit = integer(1).safeParse(queryValue(query, "orderLimit")).data;
  const distance = integer(1, 100).safeParse(
    queryValue(query, "distance"),
  ).data;
  const terms = q.split(/\s+/).filter(Boolean).slice(0, 8);
  const filters = [
    sellable,
    ...terms.map((word) => {
      const term = `%${escaped(word)}%`;
      return Prisma.sql`(p.name ILIKE ${term} OR p.sku ILIKE ${term} OR p.barcode ILIKE ${term} OR p.description ILIKE ${term}
      OR b.name ILIKE ${term} OR c.name ILIKE ${term} OR n.name ILIKE ${term})`;
    }),
  ];
  if (storeId) filters.push(Prisma.sql`sp."storeId"=${storeId}::uuid`);
  if (brandId) filters.push(Prisma.sql`p."brandId"=${brandId}::uuid`);
  if (category)
    filters.push(Prisma.sql`p."categoryId" IN (
    WITH RECURSIVE subtree AS (SELECT id FROM "Category" WHERE slug=${category} UNION
    SELECT child.id FROM "Category" child JOIN subtree s ON child."parentId"=s.id)
    SELECT id FROM subtree)`);
  const equivalent =
    scope.productId ?? idSchema.safeParse(queryValue(query, "equivalent")).data;
  if (equivalent) filters.push(Prisma.sql`sp."productId"=${equivalent}::uuid`);
  if (scope.listingIds?.length)
    filters.push(
      Prisma.sql`sp.id IN (${Prisma.join(scope.listingIds.map((id) => Prisma.sql`${id}::uuid`))})`,
    );
  if (scope.listingId) filters.push(Prisma.sql`sp.id=${scope.listingId}::uuid`);
  if (scope.exclude) filters.push(Prisma.sql`sp.id<>${scope.exclude}::uuid`);
  if (pack)
    filters.push(Prisma.sql`p."packagingType"=${pack}::"PackagingType"`);
  if (quantity) filters.push(Prisma.sql`p."unitsPerPackage"=${quantity}`);
  if (orderLimit)
    filters.push(Prisma.sql`sp."minimumOrderQuantity"<=${orderLimit}`);
  if (distance) filters.push(Prisma.sql`n."distanceKm"<=${distance}`);
  if (min) filters.push(Prisma.sql`sp."sellingPrice">=${min}::numeric`);
  if (max) filters.push(Prisma.sql`sp."sellingPrice"<=${max}::numeric`);
  if (low) filters.push(Prisma.sql`sp."sellableStock"<=sp."lowStockThreshold"`);
  const sort = {
    price: Prisma.sql`m.price`,
    total: Prisma.sql`m.total_price`,
    highest: Prisma.sql`m.price DESC`,
    nearest: Prisma.sql`m."distanceKm"`,
    name: Prisma.sql`m.name`,
  } satisfies Record<string, Prisma.Sql>;
  const key = queryValue(query, "sort");
  const order = Object.hasOwn(sort, key)
    ? sort[key as keyof typeof sort]
    : Prisma.sql`m.relevance,m."distanceKm",m.name`;
  const where = Prisma.join(filters, " AND ");
  const result = await tx.$queryRaw<
    {
      id: string | null;
      distanceKm: number;
      total: number;
      stores: number;
    }[]
  >`${activeListings(point)}, matched AS MATERIALIZED (
    SELECT sp.id,sp."storeId",n."distanceKm",sp."sellingPrice" AS price,
      sp."sellingPrice"+sp."deliveryCost" AS total_price,p.name,
      CASE WHEN lower(p.sku)=lower(${q}) THEN 0 WHEN p.name ILIKE ${escaped(q) + "%"} THEN 1 ELSE 2 END AS relevance
    ${listingJoin} WHERE ${where}
  ), totals AS (
    SELECT count(*)::int AS total,count(DISTINCT "storeId")::int AS stores FROM matched
  )
  SELECT m.id,m."distanceKm",totals.total,totals.stores
  FROM totals LEFT JOIN LATERAL (
    SELECT * FROM matched m ORDER BY ${order},m.id LIMIT ${pageSize} OFFSET ${skip}
  ) m ON true ORDER BY ${order},m.id`;
  const count = result[0];
  const rows = result.filter(
    (row): row is typeof row & { id: string } => row.id !== null,
  );
  const data = await tx.storeProduct.findMany({
    where: { id: { in: rows.map((row) => row.id) } },
    select: listingSelect,
  });
  const byId = new Map(data.map((row) => [row.id, row]));
  return {
    items: rows.flatMap((row) => {
      const listing = byId.get(row.id);
      return listing ? [{ ...listing, distanceKm: row.distanceKm }] : [];
    }),
    pagination: pagination(page, pageSize, count.total),
    storeCount: count.stores,
  };
}

const storeProjection = {
  id: true,
  name: true,
  slug: true,
  description: true,
  addressLine1: true,
  addressLine2: true,
  village: true,
  city: true,
  district: true,
  state: true,
  postalCode: true,
  logoUrl: true,
  coverImageUrl: true,
  latitude: true,
  longitude: true,
  minimumOrderAmount: true,
  hours: { orderBy: { dayOfWeek: "asc" } },
} satisfies Prisma.StoreSelect;
type PublicStore = Prisma.StoreGetPayload<{ select: typeof storeProjection }>;
export type MarketStore = PublicStore & {
  distanceKm: number;
  availableProducts: number;
  categories: string[];
  open: boolean;
};
export async function marketStores(
  point: Location | null,
  query: Query = {},
  slug?: string,
) {
  const { page, pageSize, skip, q } = pageQuery(query);
  if (!point)
    return {
      items: [] as MarketStore[],
      pagination: pagination(page, pageSize, 0),
    };
  const max = money.safeParse(queryValue(query, "minimum")).data;
  const category = queryValue(query, "category");
  const open = Prisma.sql`EXISTS (SELECT 1 FROM "StoreOperatingHours" h WHERE h."storeId"=s.id AND NOT h."isClosed"
    AND h."dayOfWeek"=extract(isodow from timezone('Asia/Kolkata',now()))::int-1
    AND to_char(timezone('Asia/Kolkata',now()),'HH24:MI')>=h."openingTime"
    AND to_char(timezone('Asia/Kolkata',now()),'HH24:MI')<h."closingTime")`;
  const where = [Prisma.sql`true`];
  if (q)
    where.push(
      Prisma.sql`(s.name ILIKE ${"%" + escaped(q) + "%"} OR s.village ILIKE ${"%" + escaped(q) + "%"} OR s.city ILIKE ${"%" + escaped(q) + "%"})`,
    );
  if (slug) where.push(Prisma.sql`s.slug=${slug}`);
  if (max) where.push(Prisma.sql`s."minimumOrderAmount"<=${max}::numeric`);
  if (queryValue(query, "open") === "yes") where.push(open);
  if (category)
    where.push(Prisma.sql`EXISTS (SELECT 1 FROM stocked scoped
    WHERE scoped."storeId"=s.id AND scoped."categoryId" IN (
      WITH RECURSIVE subtree AS (SELECT id FROM "Category" WHERE slug=${category} UNION
        SELECT child.id FROM "Category" child JOIN subtree s ON child."parentId"=s.id)
      SELECT id FROM subtree))`);
  const sort = {
    name: Prisma.sql`s.name`,
    products: Prisma.sql`"availableProducts" DESC`,
    minimum: Prisma.sql`s."minimumOrderAmount"`,
  } satisfies Record<string, Prisma.Sql>;
  const order = Object.hasOwn(sort, queryValue(query, "sort"))
    ? sort[queryValue(query, "sort") as keyof typeof sort]
    : Prisma.sql`n."distanceKm"`;
  const cte = Prisma.sql`${activeListings(point)}, stocked AS (
    SELECT sp."storeId",p."categoryId",c.name ${listingJoin} WHERE ${sellable}
  ), stats AS (
    SELECT "storeId",count(*)::int AS quantity,array_agg(DISTINCT name ORDER BY name) AS categories FROM stocked GROUP BY "storeId"
  )`;
  const from = Prisma.sql`FROM nearby n JOIN "Store" s ON s.id=n.id LEFT JOIN stats st ON st."storeId"=s.id WHERE ${Prisma.join(where, " AND ")}`;
  const [rows, [count]] = await Promise.all([
    db.$queryRaw<
      {
        id: string;
        distanceKm: number;
        availableProducts: number;
        categories: string[];
        open: boolean;
      }[]
    >`${cte}
      SELECT s.id,n."distanceKm",COALESCE(st.quantity,0) AS "availableProducts",COALESCE(st.categories,ARRAY[]::text[]) AS categories,${open} AS open
      ${from} ORDER BY ${order},s.id LIMIT ${pageSize} OFFSET ${skip}`,
    db.$queryRaw<
      { total: number }[]
    >`${cte} SELECT count(*)::int total ${from}`,
  ]);
  const records = await db.store.findMany({
    where: { id: { in: rows.map((row) => row.id) } },
    select: storeProjection,
  });
  const byId = new Map(records.map((row) => [row.id, row]));
  return {
    items: rows.flatMap((row) => {
      const store = byId.get(row.id);
      return store ? [{ ...store, ...row }] : [];
    }),
    pagination: pagination(page, pageSize, count.total),
  };
}
