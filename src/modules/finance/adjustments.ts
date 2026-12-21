import { z } from "zod";
import { conflict, idSchema, missing, positiveMoney } from "@/lib/trade";
import { audit } from "@/modules/audit/service";
import { assertRole } from "@/modules/users/policy";
import { withActor, type Actor } from "@/modules/users/repository";
import { decimal, postLedger } from "./ledger";

const reason = z.string().trim().min(5).max(500);
export function recordDeliveryExpense(
  actor: Actor,
  id: unknown,
  input: unknown,
) {
  assertRole(actor.role, ["ADMIN"]);
  const deliveryId = idSchema.parse(id);
  const { amount, idempotencyKey, description } = z
    .object({
      amount: positiveMoney,
      idempotencyKey: idSchema,
      description: reason,
    })
    .strict()
    .parse(input);
  return withActor(actor, async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Delivery" WHERE id=${deliveryId}::uuid FOR UPDATE`;
    const delivery =
      (await tx.delivery.findUnique({
        where: { id: deliveryId },
        select: { status: true },
      })) ?? missing("Delivery");
    if (
      !["DELIVERED", "RETURNED_TO_STORE", "DELIVERY_FAILED"].includes(
        delivery.status,
      )
    )
      conflict("Post expenses only once the shipment has a recorded outcome.");
    const prior = await tx.ledgerTransaction.findUnique({
      where: {
        idempotencyKey: `DELIVERY_EXPENSE_ADJUSTMENT:${deliveryId}:${idempotencyKey}`,
      },
      include: { ledgerEntryByTransaction: true },
    });
    if (prior) {
      if (
        !prior.ledgerEntryByTransaction.some((line) =>
          line.debitAmount.eq(amount),
        )
      )
        conflict("This adjustment key was used for a different amount.");
      return;
    }
    await postLedger(
      tx,
      "Delivery",
      deliveryId,
      "DELIVERY_EXPENSE_ADJUSTMENT",
      [
        ["OTHER_DELIVERY_EXPENSE", amount, 0],
        ["ADJUSTMENT_CLEARING", 0, amount],
      ],
      idempotencyKey,
    );
    await audit(
      tx,
      actor.id,
      "DELIVERY_EXPENSE_POSTED",
      "Delivery",
      deliveryId,
      { amount, description },
    );
  });
}
export function reverseDeliveryExpense(
  actor: Actor,
  id: unknown,
  input: unknown,
) {
  assertRole(actor.role, ["ADMIN"]);
  const idOfEvent = idSchema.parse(id);
  const description = reason.parse(input);
  return withActor(actor, async (tx) => {
    await tx.$queryRaw`SELECT id FROM "LedgerTransaction" WHERE id=${idOfEvent}::uuid FOR NO KEY UPDATE`;
    const original =
      (await tx.ledgerTransaction.findFirst({
        where: { id: idOfEvent, eventType: "DELIVERY_EXPENSE_ADJUSTMENT" },
        include: { ledgerEntryByTransaction: { include: { account: true } } },
      })) ?? missing("Operational expense adjustment");
    if (
      await tx.ledgerTransaction.findUnique({
        where: { idempotencyKey: `DELIVERY_EXPENSE_REVERSED:${idOfEvent}:` },
        select: { id: true },
      })
    )
      return;
    const lines = original.ledgerEntryByTransaction.map(
      (line) =>
        [
          line.account.code,
          decimal(line.creditAmount),
          decimal(line.debitAmount),
        ] as [string, ReturnType<typeof decimal>, ReturnType<typeof decimal>],
    );
    await postLedger(
      tx,
      "LedgerTransaction",
      idOfEvent,
      "DELIVERY_EXPENSE_REVERSED",
      lines,
    );
    await audit(
      tx,
      actor.id,
      "DELIVERY_EXPENSE_REVERSED",
      "LedgerTransaction",
      idOfEvent,
      { description },
    );
  });
}
