import { db } from "@/lib/db";
import {
  idSchema,
  integer,
  missing,
  pageQuery,
  pagination,
  type Query,
} from "@/lib/trade";
import { assertRole } from "@/modules/users/policy";
import { withActor, type Actor } from "@/modules/users/repository";
import { addCartLine, listingAvailability } from "@/modules/cart/service";
import { marketplaceLocation } from "@/modules/marketplace/location";
import { marketProduct } from "@/modules/marketplace/service";
import { marketProjection } from "@/modules/marketplace/repository";

export async function savedListings(actor: Actor, query: Query = {}) {
  assertRole(actor.role, ["SHOPKEEPER"]);
  const { page, pageSize, skip } = pageQuery(query);
  const where = { userId: actor.id };
  const [rows, total] = await Promise.all([
    db.wishlistItem.findMany({
      where,
      skip,
      take: pageSize,
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      include: { storeProduct: { select: marketProjection } },
    }),
    db.wishlistItem.count({ where }),
  ]);
  const issues = await listingAvailability(
    actor.id,
    rows.map((item) => item.storeProduct),
  );
  return {
    items: rows.map((item, index) => ({ ...item, issues: issues[index] })),
    pagination: pagination(page, pageSize, total),
  };
}
export async function setWishlist(
  actor: Actor,
  raw: unknown,
  operation: "save" | "toggle" | "remove",
) {
  assertRole(actor.role, ["SHOPKEEPER"]);
  const id = idSchema.parse(raw);
  return withActor(actor, async (tx) => {
    if (operation === "remove") {
      if (
        !(await tx.wishlistItem.deleteMany({ where: { id, userId: actor.id } }))
          .count
      )
        missing("Wishlist item");
      return false;
    }
    const key = {
      userId_storeProductId: { userId: actor.id, storeProductId: id },
    };
    const found = await tx.wishlistItem.findUnique({
      where: key,
      select: { id: true },
    });
    if (operation === "toggle" && found) {
      await tx.wishlistItem.delete({ where: { id: found.id } });
      return false;
    }
    if (
      !found &&
      !(await marketProduct(
        (await marketplaceLocation(actor.id, tx)).point,
        id,
        tx,
      ))
    )
      missing("Eligible listing");
    await tx.wishlistItem.upsert({
      where: key,
      update: {},
      create: { userId: actor.id, storeProductId: id },
    });
    return true;
  });
}
export async function moveToCart(
  actor: Actor,
  rawId: unknown,
  input?: unknown,
) {
  assertRole(actor.role, ["SHOPKEEPER"]);
  const id = idSchema.parse(rawId);
  return withActor(actor, async (tx) => {
    const saved =
      (await tx.wishlistItem.findFirst({
        where: { id, userId: actor.id },
        select: {
          storeProductId: true,
          storeProduct: { select: { minimumOrderQuantity: true } },
        },
      })) ?? missing("Wishlist item");
    const quantity =
      input === undefined
        ? saved.storeProduct.minimumOrderQuantity
        : integer(1).parse(input);
    await addCartLine(tx, actor.id, saved.storeProductId, quantity);
    await tx.wishlistItem.delete({ where: { id } });
  });
}
export async function moveToWishlist(actor: Actor, rawId: unknown) {
  assertRole(actor.role, ["SHOPKEEPER"]);
  const id = idSchema.parse(rawId);
  return withActor(actor, async (tx) => {
    const line =
      (await tx.cartItem.findFirst({
        where: { id, cart: { userId: actor.id } },
        select: { storeProductId: true },
      })) ?? missing("Cart item");
    await tx.wishlistItem.upsert({
      where: {
        userId_storeProductId: {
          userId: actor.id,
          storeProductId: line.storeProductId,
        },
      },
      update: {},
      create: { userId: actor.id, storeProductId: line.storeProductId },
    });
    await tx.cartItem.delete({ where: { id } });
  });
}
