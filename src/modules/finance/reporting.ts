import { z } from "zod";
import { db } from "@/lib/db";
import { idSchema, missing } from "@/lib/trade";
import { assertRole } from "@/modules/users/policy";
import { withActor, type Actor } from "@/modules/users/repository";
import { audit } from "@/modules/audit/service";
import { decimal, postLedger } from "./ledger";

export function financeDates(from: unknown, through: unknown) {
  const start = z.iso.date().safeParse(from).data;
  const end = z.iso.date().safeParse(through).data;
  const gte = start ? new Date(`${start}T00:00:00+05:30`) : undefined;
  const lt = end
    ? new Date(new Date(`${end}T00:00:00+05:30`).getTime() + 86_400_000)
    : undefined;
  return { gte, lt };
}
type Range = ReturnType<typeof financeDates>;

export async function financeSummary(
  actor: Actor,
  range: Range = { gte: undefined, lt: undefined },
) {
  assertRole(actor.role, ["ADMIN"]);
  const [ledger, outstanding, orders, cash, collections, refunds, routes] =
    await Promise.all([
      db.ledgerEntry.groupBy({
        by: ["accountId"],
        where: { transaction: { createdAt: range } },
        _sum: { debitAmount: true, creditAmount: true },
      }),
      db.ledgerEntry.groupBy({
        by: ["accountId"],
        where: {
          account: {
            code: { in: ["SELLER_PAYABLE", "DELIVERY_PARTNER_PAYABLE"] },
          },
        },
        _sum: { debitAmount: true, creditAmount: true },
      }),
      db.order.aggregate({
        where: {
          checkout: { completedAt: { not: null, ...range } },
          status: { notIn: ["CANCELLED", "REJECTED"] },
        },
        _sum: { productSubtotal: true, deliverySubtotal: true },
      }),
      db.cashCollection.aggregate({
        where: { remittedAt: null },
        _sum: { amount: true },
      }),
      db.ledgerEntry.aggregate({
        where: {
          transaction: {
            createdAt: range,
            eventType: {
              in: ["PAYMENT_CAPTURED", "UNALLOCATED_CAPTURE", "COD_COLLECTED"],
            },
          },
        },
        _sum: { debitAmount: true },
      }),
      db.refund.aggregate({
        where: { status: "PROCESSED", processedAt: range },
        _sum: { amount: true },
      }),
      routeLosses(range),
    ]);
  const ids = [
    ...new Set([...ledger, ...outstanding].map((row) => row.accountId)),
  ];
  const accounts = await db.ledgerAccount.findMany({
    where: { id: { in: ids } },
  });
  const names = new Map(accounts.map((row) => [row.id, row.code]));
  const balances = (rows: typeof ledger) =>
    new Map(
      rows.map((row) => [
        names.get(row.accountId),
        decimal(row._sum.debitAmount ?? 0).minus(row._sum.creditAmount ?? 0),
      ]),
    );
  const period = balances(ledger),
    broughtForward = balances(outstanding);
  const amount = (code: string) => period.get(code) ?? decimal(0);
  const revenue = amount("DELIVERY_REVENUE").negated();
  const expenses = amount("DELIVERY_EXPENSE");
  const fees = amount("PAYMENT_PROCESSING_EXPENSE");
  const otherExpenses = amount("OTHER_DELIVERY_EXPENSE");
  return {
    merchandise: orders._sum.productSubtotal ?? decimal(0),
    grossDeliveryCharges: orders._sum.deliverySubtotal ?? decimal(0),
    revenue,
    expenses,
    fees,
    otherExpenses,
    margin: revenue.minus(expenses).minus(fees).minus(otherExpenses),
    collected: collections._sum.debitAmount ?? decimal(0),
    refunds: refunds._sum.amount ?? decimal(0),
    cashHeld: cash._sum.amount ?? decimal(0),
    sellerPayable: (
      broughtForward.get("SELLER_PAYABLE") ?? decimal(0)
    ).negated(),
    partnerPayable: (
      broughtForward.get("DELIVERY_PARTNER_PAYABLE") ?? decimal(0)
    ).negated(),
    lossCount: routes.reduce((sum, row) => sum + row.deliveries, 0n),
    routes,
  };
}
async function routeLosses(range: Range) {
  return db.$queryRaw<
    {
      pickup: string;
      dropoff: string;
      deliveries: bigint;
      loss: ReturnType<typeof decimal>;
    }[]
  >`
    WITH completed AS (
      SELECT COALESCE(d."pickupAddressSnapshot"->>'district','Unknown') pickup,
        COALESCE(d."dropoffAddressSnapshot"->>'district','Unknown') dropoff,
        d."deliveryCharge"-d."finalPartnerPayout"-COALESCE(p."gatewayFee"*o."totalAmount"/NULLIF(c."totalAmount",0),0) AS contribution
      FROM "Delivery" d JOIN "Order" o ON o.id=d."orderId" JOIN "CheckoutSession" c ON c.id=o."checkoutId"
      JOIN "Payment" p ON p."checkoutId"=c.id
      WHERE d.status='DELIVERED' AND (${range.gte ?? null}::timestamptz IS NULL OR d."deliveredAt">=${range.gte ?? null}::timestamptz)
        AND (${range.lt ?? null}::timestamptz IS NULL OR d."deliveredAt"<${range.lt ?? null}::timestamptz)
    ) SELECT pickup,dropoff,COUNT(*) AS deliveries,ROUND(SUM(contribution),2) AS loss
    FROM completed WHERE contribution<0 GROUP BY pickup,dropoff ORDER BY loss,pickup,dropoff`;
}

export function remitCash(actor: Actor, input: unknown) {
  assertRole(actor.role, ["ADMIN"]);
  const id = idSchema.parse(input);
  return withActor(actor, async (tx) => {
    await tx.$queryRaw`SELECT id FROM "CashCollection" WHERE id=${id}::uuid FOR UPDATE`;
    const row =
      (await tx.cashCollection.findUnique({
        where: { id },
        include: { delivery: { select: { orderId: true } } },
      })) ?? missing("Cash collection");
    if (row.remittedAt) return;
    const now = new Date();
    await tx.cashCollection.update({
      where: { id },
      data: { remittedAt: now, remittedById: actor.id },
    });
    await postLedger(tx, "CashCollection", row.id, "COD_REMITTED", [
      ["COD_REMITTANCE_CLEARING", row.amount, 0],
      ["PARTNER_CASH_HELD", 0, row.amount],
    ]);
    await audit(tx, actor.id, "COD_REMITTANCE_RECORDED", "CashCollection", id);
  });
}

export function deliveryUnitEconomics(
  actor: Actor,
  { skip, take }: { skip: number; take: number },
) {
  assertRole(actor.role, ["ADMIN"]);
  return db.$queryRaw<
    {
      id: string;
      name: string;
      configuredCharge: ReturnType<typeof decimal>;
      packages: bigint;
      revenue: ReturnType<typeof decimal>;
      expense: ReturnType<typeof decimal>;
      fees: ReturnType<typeof decimal>;
      contribution: ReturnType<typeof decimal>;
      losses: bigint;
    }[]
  >`
  WITH delivered AS (
    SELECT d.id,d."orderId",d."packageCount",d."deliveryCharge",d."finalPartnerPayout",
      COALESCE(p."gatewayFee"*o."totalAmount"/NULLIF(c."totalAmount",0),0) AS fee
    FROM "Delivery" d JOIN "Order" o ON o.id=d."orderId" JOIN "CheckoutSession" c ON c.id=o."checkoutId"
    JOIN "Payment" p ON p."checkoutId"=c.id WHERE d.status='DELIVERED'
  ), allocation AS (
    SELECT i."masterProductId" AS id,i.quantity,i."deliverySubtotal" AS revenue,
      d."finalPartnerPayout"*i.quantity/NULLIF(d."packageCount",0) AS expense,
      d.fee*i.quantity/NULLIF(d."packageCount",0) AS fee,
      CASE WHEN d."deliveryCharge"-d."finalPartnerPayout"-d.fee<0 THEN d.id END AS loss
    FROM delivered d JOIN "OrderItem" i ON i."orderId"=d."orderId"
  )
  SELECT p.id,p.name,COALESCE(dc.cost,s.value::numeric,0) AS "configuredCharge",
    SUM(a.quantity)::bigint AS packages,ROUND(SUM(a.revenue),2) AS revenue,ROUND(SUM(a.expense),2) AS expense,
    ROUND(SUM(a.fee),2) AS fees,ROUND(SUM(a.revenue-a.expense-a.fee),2) AS contribution,COUNT(DISTINCT a.loss) AS losses
  FROM allocation a JOIN "MasterProduct" p ON p.id=a.id
  LEFT JOIN "ProductDeliveryCost" dc ON dc."productId"=p.id
  LEFT JOIN "PlatformSetting" s ON s.key='DEFAULT_PRODUCT_DELIVERY_COST'
  GROUP BY p.id,p.name,dc.cost,s.value ORDER BY contribution ASC,p.id LIMIT ${take} OFFSET ${skip}`;
}

export async function previewDeliveryMargin(
  actor: Actor,
  deliveryId: string,
  estimatedPayout: ReturnType<typeof decimal>,
) {
  assertRole(actor.role, ["ADMIN"]);
  const delivery =
    (await db.delivery.findUnique({
      where: { id: deliveryId },
      select: {
        deliveryCharge: true,
        order: {
          select: {
            totalAmount: true,
            checkout: {
              select: {
                totalAmount: true,
                paymentByCheckout: {
                  select: { gatewayFee: true, method: true },
                },
              },
            },
          },
        },
      },
    })) ?? missing("Delivery");
  const payment = delivery.order.checkout.paymentByCheckout[0];
  const bps = Number(process.env.DELIVERY_FEE_ESTIMATE_BPS ?? 0);
  const fee =
    payment?.gatewayFee && delivery.order.checkout.totalAmount.gt(0)
      ? payment.gatewayFee
          .mul(delivery.order.totalAmount)
          .div(delivery.order.checkout.totalAmount)
          .toDecimalPlaces(2)
      : payment?.method === "ONLINE" &&
          Number.isInteger(bps) &&
          bps > 0 &&
          bps <= 10000
        ? delivery.order.totalAmount.mul(bps).div(10_000).toDecimalPlaces(2)
        : decimal(0);
  return {
    fee,
    margin: delivery.deliveryCharge.minus(estimatedPayout).minus(fee),
    feeKnown:
      !!payment?.gatewayFee ||
      payment?.method === "CASH_ON_DELIVERY" ||
      bps > 0,
  };
}
