import { assertCommerceWritable } from "@/modules/operations/maintenance";
import { AppError } from "@/lib/errors";
import { conflict } from "@/lib/trade";
import { Prisma, type Store } from "@prisma/client";
import type { z } from "zod";
import { assertRole } from "@/modules/users/policy";
import { withActor, type Actor } from "@/modules/users/repository";
import { sellableCategory } from "@/modules/catalog/service";
import {
  lockDeliveryPricing,
  resolveProductDeliveryCost,
} from "@/modules/delivery-pricing/service";
import { ownedStore } from "@/modules/stores/repository";
import { storeListing } from "./repository";
import { editListing, listingStatus, newListing } from "./validation";

export function assertStoreWritable(store: Pick<Store, "status">) {
  if (store.status === "SUSPENDED")
    throw new AppError("FORBIDDEN", "This store is suspended.");
}
export function assertBelowMrp(price: string, mrp: Prisma.Decimal | null) {
  if (mrp !== null && new Prisma.Decimal(price).gt(mrp))
    conflict("Selling price cannot exceed the MRP for this package.");
}
export function listingRow(
  storeId: string,
  { productId, initialStock, ...details }: z.output<typeof newListing>,
  deliveryCost: Prisma.Decimal,
) {
  return {
    ...details,
    storeId,
    productId,
    availableStock: initialStock,
    deliveryCost,
    status: initialStock ? ("ACTIVE" as const) : ("OUT_OF_STOCK" as const),
  };
}
export function initialMovement(
  actorId: string,
  listing: { id: string; availableStock: number },
) {
  return {
    storeProductId: listing.id,
    performedBy: actorId,
    movementType: "INITIAL_STOCK" as const,
    quantity: listing.availableStock,
    previousStock: 0,
    newStock: listing.availableStock,
    reason: "Initial listing stock",
  };
}
export async function assertProductListable(
  tx: Prisma.TransactionClient,
  productId: string,
) {
  const product = await tx.masterProduct.findUnique({
    where: { id: productId },
    include: { brand: { select: { isActive: true } } },
  });
  if (
    !product?.isActive ||
    product.brand?.isActive === false ||
    !(await sellableCategory(product.categoryId, tx))
  )
    conflict("This product is unavailable for new listings.");
  return product;
}
export async function createListing(
  actor: Actor,
  storeId: string,
  input: unknown,
) {
  assertRole(actor.role, ["WHOLESALER"]);
  const data = newListing.parse(input);
  return withActor(actor, async (tx) => {
    await assertCommerceWritable(tx);
    const store = await ownedStore(actor.id, storeId, tx, true);
    assertStoreWritable(store);
    await lockDeliveryPricing(tx);
    const product = await assertProductListable(tx, data.productId);
    assertBelowMrp(data.sellingPrice, product.mrp);
    const charge = await resolveProductDeliveryCost(product.id, tx);
    const listing = await tx.storeProduct.create({
      data: listingRow(store.id, data, charge),
    });
    await tx.inventoryMovement.create({
      data: initialMovement(actor.id, listing),
    });
    return listing;
  });
}
export async function editStoreListing(
  actor: Actor,
  storeId: string,
  listingId: string,
  input: unknown,
) {
  assertRole(actor.role, ["WHOLESALER"]);
  const { reason, ...data } = editListing.parse(input);
  return withActor(actor, async (tx) => {
    await assertCommerceWritable(tx);
    const store = await ownedStore(actor.id, storeId, tx, true);
    assertStoreWritable(store);
    // Catalogue edits and price validation share the delivery pricing lock.
    await lockDeliveryPricing(tx);
    const listing = await storeListing(store.id, listingId, tx, true);
    assertBelowMrp(data.sellingPrice, listing.product.mrp);
    const updated = await tx.storeProduct.update({
      where: { id: listing.id },
      data,
    });
    if (!listing.sellingPrice.eq(updated.sellingPrice))
      await tx.productPriceHistory.create({
        data: {
          storeProductId: listing.id,
          previousPrice: listing.sellingPrice,
          newPrice: updated.sellingPrice,
          changedBy: actor.id,
          reason,
        },
      });
    return updated;
  });
}
export async function setListingStatus(
  actor: Actor,
  storeId: string,
  listingId: string,
  input: unknown,
) {
  assertRole(actor.role, ["WHOLESALER"]);
  const status = listingStatus.parse(input);
  return withActor(actor, async (tx) => {
    await assertCommerceWritable(tx);
    const store = await ownedStore(actor.id, storeId, tx, true);
    assertStoreWritable(store);
    if (status === "ACTIVE") await lockDeliveryPricing(tx);
    const listing = await storeListing(store.id, listingId, tx, true);
    if (status === "ACTIVE") await assertProductListable(tx, listing.productId);
    await tx.storeProduct.update({
      where: { id: listing.id },
      data: {
        status:
          status === "ACTIVE" && !listing.sellableStock
            ? "OUT_OF_STOCK"
            : status,
      },
    });
  });
}
