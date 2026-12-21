import { assertCommerceWritable } from "@/modules/operations/maintenance";
import { settlementSimulation } from "@/config/environment";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { conflict, idSchema, missing } from "@/lib/trade";
import { reference } from "@/modules/checkout/service";
import { audit } from "@/modules/audit/service";
import { notify } from "@/modules/notifications/service";
import { assertRole } from "@/modules/users/policy";
import { withActor, type Actor } from "@/modules/users/repository";
import { decimal, postLedger } from "./ledger";
import { z } from "zod";

const batch = z
  .object({ recipientId: idSchema, idempotencyKey: idSchema })
  .strict();

export function createSettlement(actor: Actor, input: unknown) {
  assertRole(actor.role, ["ADMIN"]);
  const { recipientId, idempotencyKey } = batch.parse(input);
  return withActor(actor, async (tx) => {
    await assertCommerceWritable(tx);
    await tx.$queryRaw`SELECT id FROM "User" WHERE id=${recipientId}::uuid FOR NO KEY UPDATE`;
    const prior = await tx.settlement.findUnique({
      where: {
        recipientUserId_idempotencyKey: {
          recipientUserId: recipientId,
          idempotencyKey,
        },
      },
    });
    if (prior) return prior.id;
    const recipient =
      (await tx.user.findUnique({
        where: { id: recipientId },
        select: { role: true, status: true },
      })) ?? missing("Recipient");
    if (
      recipient.status !== "ACTIVE" ||
      !["WHOLESALER", "DELIVERY_PERSON"].includes(recipient.role)
    )
      conflict("Select an active settlement recipient.");
    const seller = recipient.role === "WHOLESALER";
    const eligible = {
      status: { in: ["PENDING", "AVAILABLE"] as ("PENDING" | "AVAILABLE")[] },
      availableAt: { lte: new Date() },
      settlementItemBySellerPayable: { none: { active: true } },
    };
    const payables = seller
      ? await tx.sellerPayable.findMany({
          where: {
            wholesalerId: recipientId,
            ...eligible,
            order: {
              deliveryByOrder: {
                none: {
                  cashCollectionByDelivery: { some: { remittedAt: null } },
                },
              },
            },
          },
          orderBy: { createdAt: "asc" },
          take: 100,
        })
      : [];
    const earnings = seller
      ? []
      : await tx.deliveryEarning.findMany({
          where: {
            deliveryPartnerId: recipientId,
            status: eligible.status,
            availableAt: eligible.availableAt,
            delivery: {
              cashCollectionByDelivery: { none: { remittedAt: null } },
            },
            settlementItemByDeliveryEarning: { none: { active: true } },
          },
          orderBy: { createdAt: "asc" },
          take: 100,
        });
    const items = [
      ...payables.map((row) => ({
        sellerPayableId: row.id,
        amount: row.netPayableAmount,
      })),
      ...earnings.map((row) => ({
        deliveryEarningId: row.id,
        amount: row.netAmount,
      })),
    ];
    if (!items.length)
      conflict("There are no available balances for this recipient.");
    const netAmount = items.reduce(
      (total, item) => total.plus(item.amount),
      decimal(0),
    );
    const grossAmount = payables
      .reduce((total, item) => total.plus(item.grossProductAmount), decimal(0))
      .plus(
        earnings.reduce(
          (total, item) => total.plus(item.grossAmount),
          decimal(0),
        ),
      );
    const settlement = await tx.settlement.create({
      data: {
        settlementNumber: reference("GS-S"),
        recipientUserId: recipientId,
        recipientType: seller ? "WHOLESALER" : "DELIVERY_PARTNER",
        idempotencyKey,
        grossAmount,
        adjustmentAmount: netAmount.minus(grossAmount),
        netAmount,
        settlementItemBySettlement: { createMany: { data: items } },
      },
    });
    await tx.sellerPayable.updateMany({
      where: { id: { in: payables.map((row) => row.id) } },
      data: { status: "PROCESSING" },
    });
    await tx.deliveryEarning.updateMany({
      where: { id: { in: earnings.map((row) => row.id) } },
      data: { status: "PROCESSING" },
    });
    await audit(
      tx,
      actor.id,
      "SETTLEMENT_CREATED",
      "Settlement",
      settlement.id,
    );
    return settlement.id;
  });
}

export function simulateSettlement(
  actor: Actor,
  resourceId: unknown,
  input: unknown,
) {
  assertRole(actor.role, ["ADMIN"]);
  if (!settlementSimulation()) missing("Settlement simulator");
  const id = idSchema.parse(resourceId);
  const result = z
    .enum(["success", "failure", "pending", "cancel"])
    .parse(input);
  return withActor(actor, async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Settlement" WHERE id=${id}::uuid FOR UPDATE`;
    const row =
      (await tx.settlement.findUnique({
        where: { id },
        include: { settlementItemBySettlement: true },
      })) ?? missing("Settlement");
    if (row.status === "COMPLETED" || row.status === "CANCELLED") return;
    const status =
      result === "success"
        ? "COMPLETED"
        : result === "pending"
          ? "PROCESSING"
          : result === "cancel"
            ? "CANCELLED"
            : "FAILED";
    const now = new Date();
    await tx.settlement.update({
      where: { id },
      data: {
        status,
        processingAt: row.processingAt ?? now,
        completedAt: status === "COMPLETED" ? now : undefined,
        failedAt: status === "FAILED" ? now : undefined,
        providerReference: status === "COMPLETED" ? `local_${id}` : undefined,
      },
    });
    if (status === "COMPLETED" || status === "CANCELLED") {
      const next = {
        status: status === "COMPLETED" ? "SETTLED" : "AVAILABLE",
        settledAt: status === "COMPLETED" ? now : null,
      } as const;
      await tx.sellerPayable.updateMany({
        where: {
          id: {
            in: row.settlementItemBySettlement.flatMap((item) =>
              item.sellerPayableId ? [item.sellerPayableId] : [],
            ),
          },
        },
        data: next,
      });
      await tx.deliveryEarning.updateMany({
        where: {
          id: {
            in: row.settlementItemBySettlement.flatMap((item) =>
              item.deliveryEarningId ? [item.deliveryEarningId] : [],
            ),
          },
        },
        data: next,
      });
      if (status === "CANCELLED")
        await tx.settlementItem.updateMany({
          where: { settlementId: id },
          data: { active: false },
        });
    }
    if (status === "COMPLETED")
      await postLedger(tx, "Settlement", id, "SETTLEMENT_COMPLETED", [
        [
          row.recipientType === "WHOLESALER"
            ? "SELLER_PAYABLE"
            : "DELIVERY_PARTNER_PAYABLE",
          row.netAmount,
          0,
        ],
        ["SETTLEMENT_CLEARING", 0, row.netAmount],
      ]);
    await audit(tx, actor.id, `SETTLEMENT_${status}`, "Settlement", id);
    await notify(
      tx,
      row.recipientUserId,
      `SETTLEMENT_${status}`,
      "Settlement updated",
      row.settlementNumber,
      "Settlement",
      id,
    );
  });
}

export async function reconcileLedger(
  tx: Pick<Prisma.TransactionClient, "$queryRaw"> = db,
) {
  return tx.$queryRaw<
    { id: string; kind: string; difference: Prisma.Decimal }[]
  >`
    WITH differences AS (
      SELECT t.id,'UNBALANCED_LEDGER' AS kind,COALESCE(SUM(e."debitAmount"-e."creditAmount"),0) AS difference
      FROM "LedgerTransaction" t LEFT JOIN "LedgerEntry" e ON e."transactionId"=t.id
      GROUP BY t.id HAVING COUNT(e.id)<2 OR SUM(e."debitAmount"-e."creditAmount")<>0

      UNION ALL
      SELECT d.id,'DELIVERY_EARNING',COALESCE(e."netAmount",0)-d."finalPartnerPayout"
      FROM "Delivery" d LEFT JOIN "DeliveryEarning" e ON e."deliveryId"=d.id
      WHERE d.status='DELIVERED' AND (e.id IS NULL OR e."netAmount"<>d."finalPartnerPayout")

      UNION ALL
      SELECT o.id,'SELLER_PAYABLE',COALESCE(p."grossProductAmount",0)-o."productSubtotal"
      FROM "Order" o LEFT JOIN "SellerPayable" p ON p."orderId"=o.id
      WHERE o.status='DELIVERED' AND (p.id IS NULL OR p."grossProductAmount"<>o."productSubtotal")

      UNION ALL
      SELECT s.id,'SETTLEMENT_ITEMS',COALESCE(SUM(i.amount),0)-s."netAmount"
      FROM "Settlement" s LEFT JOIN "SettlementItem" i ON i."settlementId"=s.id
      GROUP BY s.id HAVING COUNT(i.id)=0 OR SUM(i.amount)<>s."netAmount"

      UNION ALL
      SELECT p.id,'COD_COLLECTION',COALESCE(SUM(cc.amount),0)-p."capturedAmount"
      FROM "Payment" p JOIN "Order" o ON o."checkoutId"=p."checkoutId"
      LEFT JOIN "Delivery" d ON d."orderId"=o.id LEFT JOIN "CashCollection" cc ON cc."deliveryId"=d.id
      WHERE p.method='CASH_ON_DELIVERY'
      GROUP BY p.id HAVING COALESCE(SUM(cc.amount),0)<>p."capturedAmount"
    ) SELECT id,kind,difference FROM differences ORDER BY kind,id LIMIT 100`;
}
