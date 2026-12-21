import { assertCommerceWritable } from "@/modules/operations/maintenance";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { conflict, integer, invalid, optionalText } from "@/lib/trade";
import { assertRole } from "@/modules/users/policy";
import { withActor, type Actor } from "@/modules/users/repository";
import { ownedStore } from "@/modules/stores/repository";
import { storeListing } from "@/modules/store-products/repository";
import { assertStoreWritable } from "@/modules/store-products/service";
import { audit } from "@/modules/audit/service";
import { notify } from "@/modules/notifications/service";

export const stockOperations = [
  "STOCK_IN",
  "STOCK_OUT",
  "ADJUSTMENT",
  "DAMAGED",
  "EXPIRED",
] as const;
export const stockInput = z
  .object({
    operation: z.enum(stockOperations),
    quantity: integer(),
    expectedStock: integer().optional(),
    reason: optionalText(300),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (!data.quantity && data.operation !== "ADJUSTMENT")
      ctx.addIssue({
        code: "custom",
        path: ["quantity"],
        message: "Enter at least one package.",
      });
    if (!data.reason && data.operation !== "STOCK_IN")
      ctx.addIssue({
        code: "custom",
        path: ["reason"],
        message: "Enter a reason.",
      });
  });
export function resultingStock(
  previous: number,
  reserved: number,
  operation: (typeof stockOperations)[number],
  quantity: number,
) {
  const next =
    operation === "ADJUSTMENT"
      ? quantity
      : previous + (operation === "STOCK_IN" ? quantity : -quantity);
  if (next < reserved)
    invalid("Stock cannot fall below the reserved quantity.");
  if (next > 1_000_000_000) invalid("Stock exceeds the supported quantity.");
  return next;
}
export async function changeStock(
  actor: Actor,
  storeId: string,
  listingId: string,
  input: unknown,
) {
  assertRole(actor.role, ["WHOLESALER"]);
  const { operation, quantity, reason, expectedStock } =
    stockInput.parse(input);
  return withActor(actor, async (tx) => {
    await assertCommerceWritable(tx);
    const store = await ownedStore(actor.id, storeId, tx, true);
    assertStoreWritable(store);
    const before = await storeListing(store.id, listingId, tx, true);
    const previousStock = before.availableStock;
    if (expectedStock !== undefined && expectedStock !== previousStock)
      conflict(
        "Stock changed while this form was open. Refresh and review the new total.",
      );
    const newStock = resultingStock(
      previousStock,
      before.reservedStock,
      operation,
      quantity,
    );
    if (newStock === previousStock)
      invalid("Enter a different stock quantity.");
    const sellable = newStock - before.reservedStock;
    const managed =
      before.status === "ACTIVE" || before.status === "OUT_OF_STOCK";
    const status = managed
      ? sellable
        ? "ACTIVE"
        : "OUT_OF_STOCK"
      : before.status;
    await tx.storeProduct.update({
      where: { id: before.id },
      data: { availableStock: newStock, status },
    });
    await tx.inventoryMovement.create({
      data: {
        storeProductId: before.id,
        performedBy: actor.id,
        movementType: operation,
        quantity: Math.abs(newStock - previousStock),
        previousStock,
        newStock,
        reason,
      },
    });
    await audit(tx, actor.id, "INVENTORY_CHANGED", "listing", before.id, {
      operation,
      previousStock,
      newStock,
    });
    if (managed && !sellable && before.sellableStock > 0)
      await notify(
        tx,
        actor.id,
        "OUT_OF_STOCK",
        "Product out of stock",
        before.product.name,
        "listing",
        before.id,
      );
    if (
      managed &&
      sellable > 0 &&
      sellable <= before.lowStockThreshold &&
      before.sellableStock > before.lowStockThreshold
    )
      await notify(
        tx,
        actor.id,
        "LOW_STOCK",
        "Product low on stock",
        before.product.name,
        "listing",
        before.id,
      );
    return { newStock };
  });
}

export async function moveReserved(
  tx: Prisma.TransactionClient,
  listingId: string,
  delta: number,
  userId: string,
  referenceId: string,
  expired = false,
) {
  const listing = await tx.storeProduct.findUniqueOrThrow({
    where: { id: listingId },
  });
  const reservedStock = listing.reservedStock + delta;
  if (reservedStock < 0 || reservedStock > listing.availableStock)
    conflict("Stock changed. Review your order and try again.");
  await tx.storeProduct.update({
    where: { id: listingId },
    data: {
      reservedStock,
      status:
        listing.status === "ACTIVE" || listing.status === "OUT_OF_STOCK"
          ? listing.availableStock > reservedStock
            ? "ACTIVE"
            : "OUT_OF_STOCK"
          : listing.status,
    },
  });
  await tx.inventoryMovement.create({
    data: {
      storeProductId: listingId,
      performedBy: userId,
      referenceId,
      quantity: Math.abs(delta),
      previousStock: listing.availableStock,
      newStock: listing.availableStock,
      previousReservedStock: listing.reservedStock,
      newReservedStock: reservedStock,
      movementType:
        delta > 0 ? "RESERVATION" : expired ? "EXPIRED" : "RESERVATION_RELEASE",
    },
  });
}

export async function handoverStock(
  tx: Prisma.TransactionClient,
  orderId: string,
  storeId: string,
  actorId: string,
  received?: Map<string, number>,
) {
  await tx.$queryRaw`SELECT id FROM "Store" WHERE id=${storeId}::uuid FOR UPDATE`;
  const returning = !!received;
  const rows = await tx.inventoryReservation.findMany({
    where: { orderId },
    orderBy: { storeProductId: "asc" },
  });
  if (
    !rows.length ||
    rows.some((row) => row.status !== (returning ? "CONSUMED" : "CONFIRMED"))
  )
    conflict("Inventory is not available for this handover.");
  for (const row of rows) {
    await tx.$queryRaw`SELECT id FROM "StoreProduct" WHERE id=${row.storeProductId}::uuid FOR UPDATE`;
    const listing = await tx.storeProduct.findUniqueOrThrow({
      where: { id: row.storeProductId },
    });
    const quantity = received
      ? (received.get(row.orderItemId) ?? 0)
      : row.quantity;
    const availableStock =
      listing.availableStock + (returning ? quantity : -quantity);
    const reservedStock =
      listing.reservedStock - (returning ? 0 : row.quantity);
    if (
      reservedStock < 0 ||
      availableStock < reservedStock ||
      availableStock > 1_000_000_000
    )
      conflict("Inventory balances cannot be reconciled.");
    const status =
      listing.status === "ACTIVE" || listing.status === "OUT_OF_STOCK"
        ? availableStock > reservedStock
          ? "ACTIVE"
          : "OUT_OF_STOCK"
        : listing.status;
    await tx.storeProduct.update({
      where: { id: listing.id },
      data: { availableStock, reservedStock, status },
    });
    if (quantity)
      await tx.inventoryMovement.create({
        data: {
          storeProductId: listing.id,
          performedBy: actorId,
          referenceId: orderId,
          quantity,
          previousStock: listing.availableStock,
          newStock: availableStock,
          previousReservedStock: listing.reservedStock,
          newReservedStock: reservedStock,
          movementType: returning ? "RETURN" : "ORDER_FULFILLED",
        },
      });
    await tx.inventoryReservation.update({
      where: { id: row.id },
      data: returning
        ? { status: "RELEASED", releasedAt: new Date() }
        : { status: "CONSUMED", consumedAt: new Date() },
    });
  }
}
