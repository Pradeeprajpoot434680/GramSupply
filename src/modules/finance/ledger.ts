import { Prisma } from "@prisma/client";
import { conflict } from "@/lib/trade";

type Tx = Prisma.TransactionClient;
export const decimal = (value: Prisma.Decimal.Value) =>
  new Prisma.Decimal(value);
type Line = [
  account: string,
  debit: Prisma.Decimal.Value,
  credit: Prisma.Decimal.Value,
];

export async function postLedger(
  tx: Tx,
  referenceType: string,
  referenceId: string,
  eventType: string,
  lines: Line[],
  suffix = "",
) {
  const normalized = lines
    .map(([account, debit, credit]) => ({
      account,
      debit: decimal(debit),
      credit: decimal(credit),
    }))
    .filter((line) => !line.debit.isZero() || !line.credit.isZero());
  if (!normalized.length) return;
  const sum = (side: "debit" | "credit") =>
    normalized.reduce((total, line) => total.plus(line[side]), decimal(0));
  if (
    !sum("debit").eq(sum("credit")) ||
    normalized.some(
      ({ debit, credit }) =>
        debit.lt(0) ||
        credit.lt(0) ||
        (!debit.isZero() && !credit.isZero()) ||
        debit.decimalPlaces() > 2 ||
        credit.decimalPlaces() > 2,
    )
  )
    conflict("The financial event is unbalanced.");
  const idempotencyKey = [eventType, referenceId, suffix].join(":");
  const { count } = await tx.ledgerTransaction.createMany({
    data: {
      referenceType,
      referenceId,
      eventType,
      idempotencyKey,
      description: eventType.toLowerCase().replaceAll("_", " "),
    },
    skipDuplicates: true,
  });
  const journal = await tx.ledgerTransaction.findUniqueOrThrow({
    where: { idempotencyKey },
    select: { id: true, referenceType: true, currency: true },
  });
  if (count === 0) {
    const existing = await tx.ledgerEntry.findMany({
      where: { transactionId: journal.id },
      select: {
        account: { select: { code: true } },
        debitAmount: true,
        creditAmount: true,
      },
    });
    const lineKey = (
      account: string,
      debit: Prisma.Decimal,
      credit: Prisma.Decimal,
    ) => JSON.stringify([account, debit.toFixed(2), credit.toFixed(2)]);
    const posted = existing
      .map((line) =>
        lineKey(line.account.code, line.debitAmount, line.creditAmount),
      )
      .sort();
    const requested = normalized
      .map((line) => lineKey(line.account, line.debit, line.credit))
      .sort();
    if (
      journal.referenceType !== referenceType ||
      journal.currency !== "INR" ||
      JSON.stringify(posted) !== JSON.stringify(requested)
    )
      conflict(
        "The financial reference was already posted with different details.",
      );
    return;
  }
  const codes = [...new Set(normalized.map((line) => line.account))].sort();
  await tx.ledgerAccount.createMany({
    data: codes.map((code) => ({
      code,
      name: code.toLowerCase().replaceAll("_", " "),
    })),
    skipDuplicates: true,
  });
  const accounts = await tx.ledgerAccount.findMany({
    where: { code: { in: codes } },
  });
  const ids = new Map(accounts.map((account) => [account.code, account.id]));
  await tx.ledgerEntry.createMany({
    data: normalized.map(({ account, debit, credit }) => ({
      accountId: ids.get(account)!,
      transactionId: journal.id,
      debitAmount: debit,
      creditAmount: credit,
    })),
  });
}

export async function postOrderFunding(
  tx: Tx,
  order: {
    id: string;
    productSubtotal: Prisma.Decimal;
    deliverySubtotal: Prisma.Decimal;
    totalAmount: Prisma.Decimal;
  },
  cod: boolean,
) {
  await postLedger(
    tx,
    "Order",
    order.id,
    cod ? "COD_RECEIVABLE_CREATED" : "PAYMENT_CAPTURED",
    [
      [
        cod ? "CUSTOMER_RECEIVABLE" : "PAYMENT_PROVIDER_CLEARING",
        order.totalAmount,
        0,
      ],
      ["SELLER_PAYABLE", 0, order.productSubtotal],
      ["DEFERRED_DELIVERY_REVENUE", 0, order.deliverySubtotal],
    ],
  );
}

export async function postProviderFee(
  tx: Tx,
  paymentId: string,
  fee: Prisma.Decimal,
) {
  return postLedger(tx, "Payment", paymentId, "PROVIDER_FEE", [
    ["PAYMENT_PROCESSING_EXPENSE", fee, 0],
    ["PAYMENT_PROVIDER_CLEARING", 0, fee],
  ]);
}

export async function postRefundObligation(
  tx: Tx,
  refundId: string,
  products: Prisma.Decimal,
  delivery: Prisma.Decimal,
  cod = false,
) {
  return postLedger(
    tx,
    "Refund",
    refundId,
    cod ? "COD_RECEIVABLE_REVERSED" : "REFUND_OBLIGATION",
    [
      ["SELLER_PAYABLE", products, 0],
      ["DEFERRED_DELIVERY_REVENUE", delivery, 0],
      [
        cod ? "CUSTOMER_RECEIVABLE" : "REFUND_PAYABLE",
        0,
        products.plus(delivery),
      ],
    ],
  );
}
