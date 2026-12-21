import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { conflict, idSchema, missing } from "@/lib/trade";
import { audit } from "@/modules/audit/service";
import { lockDeliveryPricing } from "@/modules/delivery-pricing/service";
import { withActor, type Actor } from "@/modules/users/repository";
import { assertRole } from "@/modules/users/policy";
import {
  brandInput,
  categoryInput,
  productInput,
  type ProductInput,
} from "./validation";

const normalizeName = (name: string) =>
  name.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
export function productIdentity(data: ProductInput) {
  const parts = [
    normalizeName(data.name),
    data.brandId,
    data.baseUnit,
    new Prisma.Decimal(data.unitQuantity).toString(),
    data.packagingType,
    data.unitsPerPackage,
  ];
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex");
}
export async function saveCategory(
  actor: Actor,
  input: unknown,
  resourceId?: string,
) {
  assertRole(actor.role, ["ADMIN"]);
  const data = categoryInput.parse(input);
  const id = resourceId ? idSchema.parse(resourceId) : undefined;
  return withActor(actor, async (tx) => {
    await lockDeliveryPricing(tx);
    let parent = data.parentId;
    while (parent) {
      if (parent === id) conflict("A category cannot be its own ancestor.");
      const row: { parentId: string | null } | null =
        await tx.category.findUnique({
          where: { id: parent },
          select: { parentId: true },
        });
      if (!row) missing("Parent category");
      parent = row.parentId;
    }
    if (
      id &&
      !(await tx.category.findUnique({ where: { id }, select: { id: true } }))
    )
      missing("Category");
    return id
      ? tx.category.update({ where: { id }, data })
      : tx.category.create({ data });
  });
}
export async function saveBrand(
  actor: Actor,
  input: unknown,
  resourceId?: string,
) {
  assertRole(actor.role, ["ADMIN"]);
  const validated = brandInput.parse(input);
  const data = { ...validated, normalizedName: normalizeName(validated.name) };
  const id = resourceId ? idSchema.parse(resourceId) : undefined;
  return withActor(actor, async (tx) => {
    await lockDeliveryPricing(tx);
    if (
      id &&
      !(await tx.brand.findUnique({ where: { id }, select: { id: true } }))
    )
      missing("Brand");
    return id
      ? tx.brand.update({ where: { id }, data })
      : tx.brand.create({ data });
  });
}
export async function writeProduct(
  tx: Prisma.TransactionClient,
  actorId: string,
  data: ProductInput,
  id?: string,
) {
  const identityKey = productIdentity(data);
  const category =
    (await tx.category.findUnique({
      where: { id: data.categoryId },
      select: { isActive: true },
    })) ?? missing("Category");
  const brand = data.brandId
    ? ((await tx.brand.findUnique({
        where: { id: data.brandId },
        select: { isActive: true },
      })) ?? missing("Brand"))
    : null;
  if (
    data.isActive &&
    (!category.isActive ||
      brand?.isActive === false ||
      !(await sellableCategory(data.categoryId, tx)))
  )
    conflict("An active product needs an active category and brand.");
  const duplicate = await tx.masterProduct.findFirst({
    where: {
      id: id ? { not: id } : undefined,
      OR: [
        { identityKey },
        { sku: data.sku },
        ...(data.barcode ? [{ barcode: data.barcode }] : []),
      ],
    },
    select: { sku: true },
  });
  if (duplicate)
    conflict(
      `An equivalent package, SKU or barcode already exists (${duplicate.sku}).`,
    );
  if (!id)
    return tx.masterProduct.create({
      data: { ...data, identityKey, createdBy: actorId },
    });
  const before =
    (await tx.masterProduct.findUnique({
      where: { id },
      select: {
        isActive: true,
        identityKey: true,
        _count: { select: { listings: true } },
      },
    })) ?? missing("Product");
  if (before._count.listings && before.identityKey !== identityKey)
    conflict(
      "This sellable package already has listings. Create a separate product for a different package identity.",
    );
  if (
    data.mrp &&
    (await tx.storeProduct.findFirst({
      where: { productId: id, sellingPrice: { gt: data.mrp } },
      select: { id: true },
    }))
  )
    conflict("The new MRP is below an existing wholesale listing price.");
  if (before.isActive && !data.isActive)
    await audit(tx, actorId, "PRODUCT_DEACTIVATED", "product", id);
  return tx.masterProduct.update({
    where: { id },
    data: { ...data, identityKey },
  });
}
export async function saveProduct(
  actor: Actor,
  input: unknown,
  resourceId?: string,
) {
  assertRole(actor.role, ["ADMIN"]);
  const data = productInput.parse(input);
  const id = resourceId ? idSchema.parse(resourceId) : undefined;
  return withActor(actor, async (tx) => {
    await lockDeliveryPricing(tx);
    return writeProduct(tx, actor.id, data, id);
  });
}
export async function sellableCategory(
  id: string,
  tx: Prisma.TransactionClient,
) {
  const [row] = await tx.$queryRaw<{ active: boolean }[]>`
    WITH RECURSIVE ancestors AS (
      SELECT id,"parentId","isActive" FROM "Category" WHERE id = ${id}::uuid
      UNION
      SELECT p.id,p."parentId",p."isActive" FROM "Category" p JOIN ancestors c ON p.id=c."parentId"
    )
    SELECT COALESCE(bool_and("isActive"), false) AS active FROM ancestors`;
  return row.active;
}
