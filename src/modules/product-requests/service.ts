import { z } from "zod";
import { db } from "@/lib/db";
import {
  conflict,
  idSchema,
  missing,
  optionalId,
  optionalInteger,
  optionalMeasure,
  optionalText,
  pageQuery,
  pagination,
  queryValue,
  sku,
  text,
  type Query,
} from "@/lib/trade";
import { assertRole } from "@/modules/users/policy";
import { withActor, type Actor } from "@/modules/users/repository";
import { ownedStore } from "@/modules/stores/repository";
import {
  assertStoreWritable,
  assertProductListable,
} from "@/modules/store-products/service";
import { barcode, productInput } from "@/modules/catalog/validation";
import { writeProduct } from "@/modules/catalog/service";
import { lockDeliveryPricing } from "@/modules/delivery-pricing/service";
import { audit } from "@/modules/audit/service";
import { notify } from "@/modules/notifications/service";

export const requestInput = z
  .object({
    storeId: idSchema,
    productName: text(120).min(2),
    description: optionalText(1800),
    suggestedCategoryId: optionalId,
    suggestedBrandName: optionalText(120),
    barcode,
    packagingDetails: text(300).min(2),
    unitQuantity: optionalMeasure,
    unitsPerPackage: optionalInteger(),
    weightGrams: optionalMeasure,
  })
  .strict();
const reviewInput = z.discriminatedUnion("operation", [
  z
    .object({ operation: z.literal("REJECT"), remarks: text(400).min(2) })
    .strict(),
  z
    .object({ operation: z.literal("LINK"), sku, remarks: optionalText(400) })
    .strict(),
  z
    .object({
      operation: z.literal("CREATE"),
      product: productInput,
      remarks: optionalText(400),
    })
    .strict(),
]);
export async function submitRequest(actor: Actor, input: unknown) {
  assertRole(actor.role, ["WHOLESALER"]);
  const data = requestInput.parse(input);
  return withActor(actor, async (tx) => {
    const store = await ownedStore(actor.id, data.storeId, tx, true);
    assertStoreWritable(store);
    if (
      data.suggestedCategoryId &&
      !(await tx.category.findUnique({
        where: { id: data.suggestedCategoryId },
        select: { id: true },
      }))
    )
      missing("Category");
    return tx.productRequest.create({
      data: { ...data, requestedBy: actor.id },
      select: { id: true },
    });
  });
}
export async function reviewRequest(
  actor: Actor,
  requestId: unknown,
  input: unknown,
) {
  assertRole(actor.role, ["ADMIN"]);
  const id = idSchema.parse(requestId);
  const data = reviewInput.parse(input);
  return withActor(actor, async (tx) => {
    await lockDeliveryPricing(tx);
    await tx.$queryRaw`SELECT id FROM "ProductRequest" WHERE id = ${id}::uuid FOR UPDATE`;
    const request =
      (await tx.productRequest.findUnique({ where: { id } })) ??
      missing("Product request");
    if (request.status !== "PENDING")
      conflict("This request has already been reviewed.");
    let approvedProductId: string | undefined;
    if (data.operation === "LINK") {
      const target =
        (await tx.masterProduct.findUnique({
          where: { sku: data.sku },
          select: { id: true, barcode: true },
        })) ?? missing("Catalog product");
      if (
        request.barcode &&
        target.barcode &&
        request.barcode !== target.barcode
      )
        conflict("The selected SKU has a different barcode.");
      approvedProductId = (await assertProductListable(tx, target.id)).id;
    }
    if (data.operation === "CREATE") {
      if (!data.product.isActive)
        conflict("A newly approved product must be active.");
      if (request.barcode && data.product.barcode !== request.barcode)
        conflict(
          "Use the request barcode or link to its equivalent catalog product.",
        );
      approvedProductId = (await writeProduct(tx, actor.id, data.product)).id;
      await assertProductListable(tx, approvedProductId);
    }
    const status = approvedProductId ? "APPROVED" : "REJECTED";
    await tx.productRequest.update({
      where: { id },
      data: {
        status,
        approvedProductId,
        adminRemarks: data.remarks,
        reviewedBy: actor.id,
        reviewedAt: new Date(),
      },
    });
    await audit(
      tx,
      actor.id,
      `PRODUCT_REQUEST_${status}`,
      "product-request",
      id,
      { approvedProductId: approvedProductId ?? null },
    );
    await notify(
      tx,
      request.requestedBy,
      `PRODUCT_REQUEST_${status}`,
      status === "APPROVED"
        ? "Product request approved"
        : "Product request rejected",
      request.productName,
      "product-request",
      id,
    );
    return { approvedProductId };
  });
}
export async function productRequests(query: Query, requestedBy?: string) {
  const { page, pageSize, skip, q } = pageQuery(query);
  const status = z
    .enum(["PENDING", "APPROVED", "REJECTED"])
    .safeParse(queryValue(query, "status")).data;
  const where = {
    requestedBy,
    status,
    ...(q
      ? { productName: { contains: q, mode: "insensitive" as const } }
      : {}),
  };
  const [items, total] = await Promise.all([
    db.productRequest.findMany({
      where,
      skip,
      take: pageSize,
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      include: {
        store: { select: { name: true } },
        approvedProduct: { select: { sku: true } },
      },
    }),
    db.productRequest.count({ where }),
  ]);
  return { items, pagination: pagination(page, pageSize, total) };
}
