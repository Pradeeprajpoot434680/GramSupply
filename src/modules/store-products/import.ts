import { assertCommerceWritable } from "@/modules/operations/maintenance";
import { Prisma } from "@prisma/client";
import { parse } from "csv-parse/sync";
import { db } from "@/lib/db";
import { invalid, sku } from "@/lib/trade";
import { ownedStore } from "@/modules/stores/repository";
import { assertRole } from "@/modules/users/policy";
import { withActor, type Actor } from "@/modules/users/repository";
import {
  getDefaultProductDeliveryCost,
  lockDeliveryPricing,
} from "@/modules/delivery-pricing/service";
import { activeCategoryIds } from "@/modules/catalog/repository";
import { assertStoreWritable, initialMovement, listingRow } from "./service";
import { newListing } from "./validation";

export const csvColumns = [
  "master_product_sku",
  "selling_price",
  "stock",
  "minimum_order_quantity",
  "low_stock_threshold",
  "seller_sku",
] as const;
export const csvMaxBytes = 128 * 1024;
export function csvMaxRows() {
  const value = Number(process.env.PRODUCT_IMPORT_MAX_ROWS || 200);
  return Number.isInteger(value) && value > 0 && value <= 200 ? value : 200;
}
export function parseCsv(input: unknown) {
  if (typeof input !== "string" || Buffer.byteLength(input) > csvMaxBytes)
    invalid("Choose a CSV file up to 128 KB.");
  let records: string[][];
  try {
    records = parse(input, {
      bom: true,
      skip_empty_lines: true,
      relax_column_count: true,
      trim: true,
      max_record_size: 4096,
    });
  } catch {
    return invalid(
      "CSV format is invalid. Check quoted fields and the template.",
    );
  }
  const [header, ...rows] = records;
  if (!header || header.join(",") !== csvColumns.join(","))
    invalid("Use the columns in the CSV template, in the same order.");
  if (!rows.length || rows.length > csvMaxRows())
    invalid(`Include between 1 and ${csvMaxRows()} rows.`);
  return rows.map((columns, index) => ({ columns, row: index + 2 }));
}
async function evaluate(
  tx: Prisma.TransactionClient,
  storeId: string,
  records: ReturnType<typeof parseCsv>,
  fallback: Prisma.Decimal,
) {
  const [products, categories] = await Promise.all([
    tx.masterProduct.findMany({
      where: {
        sku: {
          in: records.flatMap(
            ({ columns }) => sku.safeParse(columns[0]).data ?? [],
          ),
        },
      },
      include: { brand: { select: { isActive: true } }, deliveryCost: true },
    }),
    activeCategoryIds(tx),
  ]);
  const activeCategories = new Set(categories);
  const bySku = new Map(products.map((product) => [product.sku, product]));
  const sellers = records.flatMap(
    ({ columns }) => sku.safeParse(columns[5]).data ?? [],
  );
  const existing = await tx.storeProduct.findMany({
    where: {
      storeId,
      OR: [
        { productId: { in: products.map((product) => product.id) } },
        { sellerSku: { in: sellers } },
      ],
    },
    select: { productId: true, sellerSku: true },
  });
  const usedProducts = new Set(existing.map((row) => row.productId));
  const usedSellers = new Set(
    existing.map((row) => row.sellerSku).filter(Boolean),
  );
  return records.map(({ columns, row }) => {
    const [
      productSku,
      sellingPrice,
      initialStock,
      minimumOrderQuantity,
      lowStockThreshold,
      sellerSku,
    ] = columns;
    const code = sku.safeParse(productSku).data;
    const product = code ? bySku.get(code) : undefined;
    const fail = (error: string) => ({ row, sku: productSku, error });
    if (columns.length !== csvColumns.length)
      return fail("Incorrect number of columns.");
    if (!product) return fail("Unknown master product SKU.");
    if (
      !product.isActive ||
      product.brand?.isActive === false ||
      !activeCategories.has(product.categoryId)
    )
      return fail("Master product is inactive.");
    if (usedProducts.has(product.id))
      return fail("Product is already listed or repeated in this file.");
    const data = newListing.safeParse({
      productId: product.id,
      sellingPrice,
      initialStock,
      minimumOrderQuantity,
      lowStockThreshold,
      sellerSku,
    });
    if (!data.success)
      return fail(
        data.error.issues
          .map((issue) => `${issue.path.join(".")} – ${issue.message}`)
          .join(" "),
      );
    if (data.data.sellerSku && usedSellers.has(data.data.sellerSku))
      return fail("Seller SKU is already in use or repeated.");
    if (
      product.mrp !== null &&
      new Prisma.Decimal(sellingPrice).gt(product.mrp)
    )
      return fail("Selling price exceeds package MRP.");
    usedProducts.add(product.id);
    if (data.data.sellerSku) usedSellers.add(data.data.sellerSku);
    const cost = product.deliveryCost?.cost ?? fallback;
    return {
      row,
      sku: productSku,
      charge: cost.toFixed(2),
      data: data.data,
      cost,
    };
  });
}
export async function previewImport(
  actor: Actor,
  storeId: string,
  input: unknown,
) {
  assertRole(actor.role, ["WHOLESALER"]);
  const records = parseCsv(input);
  const store = await ownedStore(actor.id, storeId);
  assertStoreWritable(store);
  const rows = await evaluate(
    db,
    store.id,
    records,
    await getDefaultProductDeliveryCost(),
  );
  return rows.map((row) => ({
    row: row.row,
    sku: row.sku,
    ...("error" in row ? { error: row.error } : { charge: row.charge }),
  }));
}
export async function confirmImport(
  actor: Actor,
  storeId: string,
  input: unknown,
) {
  assertRole(actor.role, ["WHOLESALER"]);
  const records = parseCsv(input);
  return withActor(actor, async (tx) => {
    await assertCommerceWritable(tx);
    const store = await ownedStore(actor.id, storeId, tx, true);
    assertStoreWritable(store);
    const fallback = await lockDeliveryPricing(tx);
    const rows = await evaluate(tx, store.id, records, fallback);
    const valid = rows.filter((row) => "data" in row);
    const listings = await tx.storeProduct.createManyAndReturn({
      data: valid.map((row) => listingRow(store.id, row.data, row.cost)),
      select: { id: true, availableStock: true },
    });
    await tx.inventoryMovement.createMany({
      data: listings.map((listing) => initialMovement(actor.id, listing)),
    });
    return {
      imported: listings.length,
      rejected: rows
        .filter((row) => "error" in row)
        .map((row) => ({ row: row.row, sku: row.sku, error: row.error })),
    };
  });
}
