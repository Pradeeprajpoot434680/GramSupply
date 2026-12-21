import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { idSchema, missing, type Query } from "@/lib/trade";
import { assertRole } from "@/modules/users/policy";
import { withActor, type Actor } from "@/modules/users/repository";
import { marketplaceLocation, marketGeo, type Location } from "./location";
import {
  marketCategories,
  marketCategoryIsVisible,
  marketProducts,
  marketStores,
} from "./repository";

export async function marketProduct(
  point: Location | null,
  id: unknown,
  tx?: Prisma.TransactionClient,
) {
  const listingId = idSchema.parse(id);
  return (
    (await marketProducts(point, { pageSize: "1" }, { listingId }, tx))
      .items[0] ?? null
  );
}
export async function marketStore(point: Location | null, slug: string) {
  return (await marketStores(point, { pageSize: "1" }, slug)).items[0] ?? null;
}
export async function alternativeOffers(
  point: Location | null,
  listingId: unknown,
  query: Query = {},
) {
  const listing = (await marketProduct(point, listingId)) ?? missing("Listing");
  return marketProducts(
    point,
    { ...query, sort: "total" },
    { productId: listing.productId, exclude: listing.id },
  );
}
export async function marketSuggestions(userId: string, q: string) {
  const text = q.trim().slice(0, 100);
  if (text.length < 2) return { products: [], stores: [], categories: [] };
  const { point } = await marketplaceLocation(userId);
  const [offers, stores, categories] = await Promise.all([
    marketProducts(point, { q: text, pageSize: "5" }),
    marketStores(point, { q: text, pageSize: "4" }),
    marketCategories(),
  ]);
  return {
    products: offers.items.map((item) => ({
      name: item.product.name,
      href: `/shopkeeper/products/${item.id}`,
      detail: item.store.name,
    })),
    stores: stores.items.map((item) => ({
      name: item.name,
      href: `/shopkeeper/stores/${item.slug}`,
      detail: item.city ?? item.district,
    })),
    categories: categories
      .filter((item) => item.name.toLowerCase().includes(text.toLowerCase()))
      .slice(0, 4)
      .map((item) => ({
        name: item.name,
        href: `/shopkeeper/categories/${item.slug}`,
        detail: "Category",
      })),
  };
}
export async function rememberListing(actor: Actor, input: unknown) {
  assertRole(actor.role, ["SHOPKEEPER"]);
  const storeProductId = idSchema.parse(input);
  const { point } = await marketplaceLocation(actor.id);
  if (!(await marketProduct(point, storeProductId))) return;
  await withActor(actor, async (tx) => {
    await tx.marketplaceView.upsert({
      where: { userId_storeProductId: { userId: actor.id, storeProductId } },
      create: { userId: actor.id, storeProductId },
      update: { viewedAt: new Date() },
    });
    const excess = await tx.marketplaceView.findMany({
      where: { userId: actor.id },
      orderBy: [{ viewedAt: "desc" }, { storeProductId: "asc" }],
      skip: 12,
      select: { storeProductId: true },
    });
    if (excess.length)
      await tx.marketplaceView.deleteMany({
        where: {
          userId: actor.id,
          storeProductId: { in: excess.map((row) => row.storeProductId) },
        },
      });
  });
}
export async function marketplaceImageAllowed(
  userId: string,
  kind: string,
  id: string,
) {
  if (kind === "product-request") return false;
  if (kind === "category") return marketCategoryIsVisible(id);
  if (kind === "brand")
    return !!(await db.brand.findFirst({
      where: { id, isActive: true },
      select: { id: true },
    }));
  const { point } = await marketplaceLocation(userId);
  if (!point) return false;
  if (kind === "product")
    return !!(await marketProducts(point, { pageSize: "1" }, { productId: id }))
      .items.length;
  if (kind === "store-logo" || kind === "store-cover")
    return !!(
      await db.$queryRaw<
        { id: string }[]
      >`SELECT id FROM ${marketGeo(point)} n WHERE id=${id}::uuid`
    ).length;
  return false;
}
