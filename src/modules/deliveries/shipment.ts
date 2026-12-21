import { Prisma } from "@prisma/client";
import { reference } from "@/modules/checkout/service";
import { decimal } from "@/modules/finance/ledger";
import { conflict } from "@/lib/trade";

export type Tx = Prisma.TransactionClient;
export const coordinate = (value: unknown, limit: number) =>
  typeof value === "number" &&
  Number.isFinite(value) &&
  Math.abs(value) <= limit
    ? value
    : null;
const snapshot = (value: Prisma.JsonValue) =>
  value && typeof value === "object" && !Array.isArray(value) ? value : {};
export async function distanceKm(
  tx: Tx,
  a: [number, number],
  b: [number, number],
) {
  const [row] = await tx.$queryRaw<
    { distance: number }[]
  >`SELECT public.gramsupply_delivery_km(${a[0]}::float8,${a[1]}::float8,${b[0]}::float8,${b[1]}::float8) AS distance`;
  return decimal(row.distance).toDecimalPlaces(3);
}
export function shipment(
  items: Array<{
    quantity: number;
    netWeightGrams: Prisma.Decimal | null;
    grossWeightGrams: Prisma.Decimal | null;
    lengthCm: Prisma.Decimal | null;
    widthCm: Prisma.Decimal | null;
    heightCm: Prisma.Decimal | null;
  }>,
) {
  let packages = 0n,
    weight = decimal(0),
    volume = decimal(0),
    knownWeight = true,
    knownVolume = true;
  for (const item of items) {
    packages += BigInt(item.quantity);
    const grams = item.grossWeightGrams ?? item.netWeightGrams;
    if (grams?.gt(0)) weight = weight.plus(grams.mul(item.quantity));
    else knownWeight = false;
    if (item.lengthCm?.gt(0) && item.widthCm?.gt(0) && item.heightCm?.gt(0))
      volume = volume.plus(
        item.lengthCm.mul(item.widthCm).mul(item.heightCm).mul(item.quantity),
      );
    else knownVolume = false;
  }
  return {
    packageCount: packages,
    totalWeightGrams: knownWeight && items.length ? weight : null,
    totalVolumeCm3:
      knownVolume && items.length ? volume.toDecimalPlaces(3) : null,
  };
}

export async function ensureDelivery(
  tx: Tx,
  orderId: string,
  instructions?: string,
) {
  const existing = await tx.delivery.findUnique({ where: { orderId } });
  if (existing) return existing;
  const order = await tx.order.findUniqueOrThrow({
    where: { id: orderId },
    include: {
      orderItemByOrder: true,
      store: { select: { latitude: true, longitude: true } },
    },
  });
  if (order.status !== "READY_FOR_PICKUP" || !order.readyForPickupAt)
    conflict("The order must be ready for pickup.");
  const seller = snapshot(order.sellerSnapshot);
  const buyer = snapshot(order.deliveryAddressSnapshot);
  const pickupLatitude = coordinate(
    seller.latitude ?? order.store.latitude,
    90,
  );
  const pickupLongitude = coordinate(
    seller.longitude ?? order.store.longitude,
    180,
  );
  const dropoffLatitude = coordinate(buyer.latitude, 90);
  const dropoffLongitude = coordinate(buyer.longitude, 180);
  const distance =
    pickupLatitude !== null &&
    pickupLongitude !== null &&
    dropoffLatitude !== null &&
    dropoffLongitude !== null
      ? await distanceKm(
          tx,
          [pickupLatitude, pickupLongitude],
          [dropoffLatitude, dropoffLongitude],
        )
      : null;
  return tx.delivery.create({
    data: {
      deliveryNumber: reference("GS-D"),
      orderId,
      storeId: order.storeId,
      shopkeeperId: order.shopkeeperId,
      pickupAddressSnapshot: order.sellerSnapshot as Prisma.InputJsonValue,
      dropoffAddressSnapshot:
        order.deliveryAddressSnapshot as Prisma.InputJsonValue,
      pickupLatitude,
      pickupLongitude,
      dropoffLatitude,
      dropoffLongitude,
      estimatedDistanceKm: distance,
      distanceCalculationMethod: distance ? "POSTGIS_GEODESIC" : "UNKNOWN",
      deliveryCharge: order.deliverySubtotal,
      readyAt: order.readyForPickupAt,
      pickupInstructions: instructions,
      ...shipment(order.orderItemByOrder),
      deliveryStatusHistoryByDelivery: {
        create: { newStatus: "PENDING_ASSIGNMENT", actorType: "SYSTEM" },
      },
    },
  });
}
