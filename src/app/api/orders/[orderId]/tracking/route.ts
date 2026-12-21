import { requireRole } from "@/lib/authorization";
import { db } from "@/lib/db";
import { privateRead } from "@/lib/private-api";
import { idSchema, missing } from "@/lib/trade";
export function GET(
  _request: Request,
  { params }: { params: Promise<{ orderId: string }> },
) {
  return privateRead(async () => {
    const actor = await requireRole("SHOPKEEPER");
    const orderId = idSchema.parse((await params).orderId);
    const row =
      (await db.delivery.findFirst({
        where: { orderId, shopkeeperId: actor.id },
        select: {
          id: true,
          deliveryNumber: true,
          status: true,
          readyAt: true,
          currentDeliveryPartner: { select: { name: true } },
          deliveryStatusHistoryByDelivery: {
            orderBy: { createdAt: "asc" },
            take: 100,
            select: { newStatus: true, createdAt: true },
          },
        },
      })) ?? missing("Delivery");
    const allowed = [
      "PICKED_UP",
      "OUT_FOR_DELIVERY",
      "ARRIVED_AT_DROPOFF",
    ].includes(row.status);
    const latestLocation = allowed
      ? await db.deliveryLocation.findFirst({
          where: {
            deliveryId: row.id,
            receivedAt: { gte: new Date(Date.now() - 20 * 60_000) },
            delivery: {
              status: {
                in: ["PICKED_UP", "OUT_FOR_DELIVERY", "ARRIVED_AT_DROPOFF"],
              },
            },
          },
          orderBy: { receivedAt: "desc" },
          select: { latitude: true, longitude: true, receivedAt: true },
        })
      : null;
    return { ...row, latestLocation };
  });
}
