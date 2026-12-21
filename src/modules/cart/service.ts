import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { conflict, idSchema, integer, missing } from "@/lib/trade";
import { assertRole } from "@/modules/users/policy";
import { withActor, type Actor } from "@/modules/users/repository";
import { activeCategoryIds } from "@/modules/catalog/repository";
import {
  marketplaceLocation,
  marketGeo,
  type Location,
} from "@/modules/marketplace/location";
import {
  marketProjection,
  type MarketListing,
} from "@/modules/marketplace/repository";
import { itemPricing, sumPricing } from "./pricing";
import { z } from "zod";

const quantitySchema = integer(1);
export const cartChange = z
  .object({ listingId: idSchema, quantity: quantitySchema })
  .strict();

async function eligibility(
  point: Location | null,
  storeIds: string[],
  tx: Prisma.TransactionClient,
) {
  const rows = storeIds.length
    ? await tx.$queryRaw<{ id: string }[]>`
    SELECT n.id FROM ${marketGeo(point)} n WHERE n.id IN (${Prisma.join(storeIds.map((id) => Prisma.sql`${id}::uuid`))})`
    : [];
  const categories = await activeCategoryIds(tx);
  return {
    stores: new Set(rows.map((row) => row.id)),
    categories: new Set(categories),
    hasPoint: !!point,
  };
}
export function listingIssues(
  listing: MarketListing,
  quantity: number,
  scope: Awaited<ReturnType<typeof eligibility>>,
) {
  const issues = [];
  if (!scope.hasPoint)
    issues.push("Set a delivery location to check this item.");
  else if (!scope.stores.has(listing.store.id))
    issues.push(
      listing.store.status === "ACTIVE" &&
        listing.store.verificationStatus === "VERIFIED"
        ? "This store is outside your search area or no longer eligible."
        : "This store is currently unavailable.",
    );
  if (
    !listing.product.isActive ||
    listing.product.brand?.isActive === false ||
    !scope.categories.has(listing.product.categoryId) ||
    listing.status !== "ACTIVE"
  )
    issues.push("This product is no longer available.");
  if (listing.sellableStock < quantity)
    issues.push(
      `Only ${listing.sellableStock} packages are currently available.`,
    );
  if (quantity < listing.minimumOrderQuantity)
    issues.push(`Order at least ${listing.minimumOrderQuantity} packages.`);
  if (
    listing.maximumOrderQuantity !== null &&
    quantity > listing.maximumOrderQuantity
  )
    issues.push(`Order at most ${listing.maximumOrderQuantity} packages.`);
  return issues;
}

export async function addCartLine(
  tx: Prisma.TransactionClient,
  userId: string,
  listingId: string,
  quantity: number,
) {
  await tx.$queryRaw`SELECT id FROM "StoreProduct" WHERE id=${listingId}::uuid FOR SHARE`;
  const listing =
    (await tx.storeProduct.findUnique({
      where: { id: listingId },
      select: marketProjection,
    })) ?? missing("Product");
  const cart = await tx.cart.upsert({
    where: { userId },
    create: { userId },
    update: {},
    select: { id: true },
  });
  const existing = await tx.cartItem.findUnique({
    where: {
      cartId_storeProductId: { cartId: cart.id, storeProductId: listingId },
    },
  });
  const final = quantitySchema.parse((existing?.quantity ?? 0) + quantity);
  const { point } = await marketplaceLocation(userId, tx);
  const issues = listingIssues(
    listing,
    final,
    await eligibility(point, [listing.store.id], tx),
  );
  if (issues.length) conflict(issues.join(" "));
  if (existing)
    return tx.cartItem.update({
      where: { id: existing.id },
      data: { quantity: final },
    });
  if ((await tx.cartItem.count({ where: { cartId: cart.id } })) >= 200)
    conflict("Your cart has reached 200 distinct listings.");
  return tx.cartItem.create({
    data: {
      cartId: cart.id,
      storeProductId: listingId,
      quantity: final,
      priceAtAddition: listing.sellingPrice,
      deliveryCostAtAddition: listing.deliveryCost,
    },
  });
}

export async function addToCart(actor: Actor, input: unknown) {
  assertRole(actor.role, ["SHOPKEEPER"]);
  const { listingId, quantity } = cartChange.parse(input);
  return withActor(actor, (tx) =>
    addCartLine(tx, actor.id, listingId, quantity),
  );
}
export async function updateCartLine(
  actor: Actor,
  itemId: unknown,
  input: unknown,
) {
  assertRole(actor.role, ["SHOPKEEPER"]);
  const id = idSchema.parse(itemId);
  const change = z
    .object({
      quantity: quantitySchema,
      mode: z.enum(["set", "increase", "decrease"]).default("set"),
    })
    .strict()
    .parse(input);
  return withActor(actor, async (tx) => {
    const item =
      (await tx.cartItem.findFirst({
        where: { id, cart: { userId: actor.id } },
        select: { id: true, quantity: true, storeProductId: true },
      })) ?? missing("Cart item");
    const quantity = quantitySchema.parse(
      change.mode === "set"
        ? change.quantity
        : item.quantity +
            (change.mode === "increase" ? change.quantity : -change.quantity),
    );
    await tx.$queryRaw`SELECT id FROM "StoreProduct" WHERE id=${item.storeProductId}::uuid FOR SHARE`;
    const listing = await tx.storeProduct.findUniqueOrThrow({
      where: { id: item.storeProductId },
      select: marketProjection,
    });
    const { point } = await marketplaceLocation(actor.id, tx);
    const issues = listingIssues(
      listing,
      quantity,
      await eligibility(point, [listing.store.id], tx),
    );
    if (issues.length) conflict(issues.join(" "));
    return tx.cartItem.update({ where: { id }, data: { quantity } });
  });
}
export async function removeCartLines(
  actor: Actor,
  scope: { itemId?: unknown; storeId?: unknown } = {},
) {
  assertRole(actor.role, ["SHOPKEEPER"]);
  const id =
    scope.itemId === undefined ? undefined : idSchema.parse(scope.itemId);
  const storeId =
    scope.storeId === undefined ? undefined : idSchema.parse(scope.storeId);
  return withActor(actor, async (tx) => {
    const { count } = await tx.cartItem.deleteMany({
      where: {
        id,
        cart: { userId: actor.id },
        storeProduct: storeId ? { storeId } : undefined,
      },
    });
    if (id && !count) missing("Cart item");
  });
}
export async function cartCount(userId: string) {
  return (
    (
      await db.cartItem.aggregate({
        where: { cart: { userId } },
        _sum: { quantity: true },
      })
    )._sum.quantity ?? 0
  );
}
export async function validateCart(
  actor: Actor,
  tx: Prisma.TransactionClient = db,
  checkoutPoint?: Location,
) {
  assertRole(actor.role, ["SHOPKEEPER"]);
  const [{ point }, rows] = await Promise.all([
    marketplaceLocation(actor.id, tx),
    tx.cartItem.findMany({
      where: { cart: { userId: actor.id } },
      include: { storeProduct: { select: marketProjection } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    }),
  ]);
  const eligible = await eligibility(
    checkoutPoint ?? point,
    [...new Set(rows.map((row) => row.storeProduct.store.id))],
    tx,
  );
  const entries = rows.map(({ storeProduct: listing, ...item }) => {
    const issues = listingIssues(listing, item.quantity, eligible);
    return {
      ...item,
      listing,
      issues,
      pricing: itemPricing(
        listing.sellingPrice,
        listing.deliveryCost,
        item.quantity,
      ),
      priceChanged: !item.priceAtAddition.eq(listing.sellingPrice),
      deliveryChanged: !item.deliveryCostAtAddition.eq(listing.deliveryCost),
    };
  });
  const grouped = new Map<string, typeof entries>();
  for (const entry of entries) {
    const id = entry.listing.store.id;
    const items = grouped.get(id);
    if (items) items.push(entry);
    else grouped.set(id, [entry]);
  }
  const groups = Array.from(grouped.values(), (items) => {
    const store = items[0].listing.store;
    const pricing = sumPricing(items.map((item) => item.pricing));
    const validProducts = sumPricing(
      items.filter((item) => !item.issues.length).map((item) => item.pricing),
    ).products;
    const minimumRemaining = Prisma.Decimal.max(
      store.minimumOrderAmount.minus(validProducts),
      0,
    );
    return {
      store,
      items,
      pricing,
      minimumRemaining,
      ready:
        minimumRemaining.isZero() && items.every((item) => !item.issues.length),
    };
  });
  return {
    groups,
    pricing: sumPricing(groups.map((group) => group.pricing)),
    count: entries.reduce((total, item) => total + item.quantity, 0),
    ready: groups.length > 0 && groups.every((group) => group.ready),
  };
}
export async function listingAvailability(
  userId: string,
  listings: MarketListing[],
) {
  const { point } = await marketplaceLocation(userId);
  const scope = await eligibility(
    point,
    [...new Set(listings.map((listing) => listing.store.id))],
    db,
  );
  return listings.map((listing) =>
    listingIssues(listing, listing.minimumOrderQuantity, scope),
  );
}
