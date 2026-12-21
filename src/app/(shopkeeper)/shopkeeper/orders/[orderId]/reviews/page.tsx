import Link from "next/link";
import { notFound } from "next/navigation";
import { dashboardUser } from "@/lib/authorization";
import { db } from "@/lib/db";
import { idSchema } from "@/lib/trade";
import { ReviewForm } from "@/components/reviews/form";
export default async function Page({
  params,
}: {
  params: Promise<{ orderId: string }>;
}) {
  const actor = await dashboardUser("SHOPKEEPER"),
    { orderId } = await params;
  if (!idSchema.safeParse(orderId).success) notFound();
  const order = await db.order.findFirst({
    where: { id: orderId, shopkeeperId: actor.id, status: "DELIVERED" },
    select: {
      store: { select: { id: true, name: true } },
      orderItemByOrder: {
        select: { masterProductId: true, productName: true },
      },
      deliveryByOrder: { where: { status: "DELIVERED" }, select: { id: true } },
      purchaseReviews: {
        select: {
          kind: true,
          subjectId: true,
          rating: true,
          comment: true,
          status: true,
        },
      },
    },
  });
  if (!order) notFound();
  const targets = [
    { kind: "STORE", id: order.store.id, name: order.store.name },
    ...[
      ...new Map(
        order.orderItemByOrder.map((row) => [row.masterProductId, row]),
      ).values(),
    ].map((row) => ({
      kind: "PRODUCT",
      id: row.masterProductId,
      name: row.productName,
    })),
    ...order.deliveryByOrder.map((row) => ({
      kind: "DELIVERY",
      id: row.id,
      name: "Delivery experience",
    })),
  ];
  return (
    <main className="wrap space-y-4 py-8">
      <Link href={`/shopkeeper/orders/${orderId}`} className="underline">
        Back to order
      </Link>
      <h1 className="text-3xl font-bold">Review your purchase</h1>
      {targets.map((target) => {
        const existing = order.purchaseReviews.find(
          (row) => row.kind === target.kind && row.subjectId === target.id,
        );
        return (
          <section
            className="panel space-y-2"
            key={`${target.kind}:${target.id}`}
          >
            <h2 className="font-semibold">{target.name}</h2>
            {existing && <p>{existing.status.toLowerCase()}</p>}
            <ReviewForm action="save" label="Submit review">
              <input type="hidden" name="orderId" value={orderId} />
              <input type="hidden" name="kind" value={target.kind} />
              <input type="hidden" name="subjectId" value={target.id} />
              <label className="grid gap-1">
                Rating from 1 to 5
                <input
                  className="rounded border p-2"
                  name="rating"
                  type="number"
                  min={1}
                  max={5}
                  defaultValue={existing?.rating}
                  required
                />
              </label>
              <label className="grid gap-1">
                Review
                <textarea
                  className="rounded border p-2"
                  name="comment"
                  minLength={5}
                  maxLength={1500}
                  required
                  defaultValue={existing?.comment}
                />
              </label>
            </ReviewForm>
          </section>
        );
      })}
    </main>
  );
}
