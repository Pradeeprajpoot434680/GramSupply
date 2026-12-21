import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { conflict, idSchema, missing, money } from "@/lib/trade";
import { audit } from "@/modules/audit/service";
import { assertRole } from "@/modules/users/policy";
import { withActor, type Actor } from "@/modules/users/repository";

export const defaultCostKey = "DEFAULT_PRODUCT_DELIVERY_COST";
export async function lockDeliveryPricing(tx: Prisma.TransactionClient) {
  const [setting] = await tx.$queryRaw<{ value: string }[]>`
    SELECT value FROM "PlatformSetting" WHERE key = ${defaultCostKey} FOR UPDATE`;
  if (!setting) conflict("Configure the platform delivery charge first.");
  return new Prisma.Decimal(money.parse(setting.value));
}
export async function getDefaultProductDeliveryCost(
  tx: Prisma.TransactionClient = db,
) {
  const setting = await tx.platformSetting.findUnique({
    where: { key: defaultCostKey },
  });
  if (!setting) conflict("Configure the platform delivery charge first.");
  return new Prisma.Decimal(money.parse(setting.value));
}
export function getProductDeliveryCost(
  productId: string,
  tx: Prisma.TransactionClient = db,
) {
  return tx.productDeliveryCost.findUnique({ where: { productId } });
}
export async function resolveProductDeliveryCost(
  productId: string,
  tx: Prisma.TransactionClient = db,
) {
  return (
    (await getProductDeliveryCost(productId, tx))?.cost ??
    (await getDefaultProductDeliveryCost(tx))
  );
}
export async function updateProductDeliveryCost(
  actor: Actor,
  productId: unknown,
  input: unknown,
) {
  assertRole(actor.role, ["ADMIN"]);
  const id = idSchema.parse(productId);
  const cost = input === null ? null : new Prisma.Decimal(money.parse(input));
  return withActor(actor, async (tx) => {
    const fallback = await lockDeliveryPricing(tx);
    if (
      !(await tx.masterProduct.findUnique({
        where: { id },
        select: { id: true },
      }))
    )
      missing("Product");
    const before = await getProductDeliveryCost(id, tx);
    if (cost !== null) {
      await tx.productDeliveryCost.upsert({
        where: { productId: id },
        create: { productId: id, cost },
        update: { cost },
      });
    } else {
      await tx.productDeliveryCost.deleteMany({ where: { productId: id } });
    }
    const effective = cost ?? fallback;
    const { count } = await tx.storeProduct.updateMany({
      where: { productId: id },
      data: { deliveryCost: effective },
    });
    await audit(tx, actor.id, "PRODUCT_DELIVERY_COST_CHANGED", "product", id, {
      oldCost: before?.cost.toFixed(2) ?? null,
      newCost: cost?.toFixed(2) ?? null,
      effectiveCost: effective.toFixed(2),
      affected: count,
    });
    return count;
  });
}
export async function updateDefaultDeliveryCost(actor: Actor, input: unknown) {
  assertRole(actor.role, ["ADMIN"]);
  const cost = new Prisma.Decimal(money.parse(input));
  return withActor(actor, async (tx) => {
    const before = await lockDeliveryPricing(tx);
    await tx.platformSetting.update({
      where: { key: defaultCostKey },
      data: { value: cost.toFixed(2), updatedBy: actor.id },
    });
    const { count } = await tx.storeProduct.updateMany({
      where: { product: { deliveryCost: null } },
      data: { deliveryCost: cost },
    });
    await audit(
      tx,
      actor.id,
      "DEFAULT_DELIVERY_COST_CHANGED",
      "setting",
      defaultCostKey,
      {
        oldCost: before.toFixed(2),
        newCost: cost.toFixed(2),
        affected: count,
      },
    );
    return count;
  });
}
