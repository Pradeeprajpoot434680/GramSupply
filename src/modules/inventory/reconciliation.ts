import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";

export function reconcileInventory(
  tx: Pick<Prisma.TransactionClient, "$queryRaw"> = db,
) {
  return tx.$queryRaw<
    {
      id: string;
      reservedStock: number;
      reservationTotal: string;
    }[]
  >`
    WITH outstanding AS (
      SELECT "storeProductId", SUM(quantity) AS quantity
      FROM "InventoryReservation"
      WHERE status IN ('HELD', 'CONFIRMED')
      GROUP BY "storeProductId"
    )
    SELECT p.id, p."reservedStock",
      COALESCE(r.quantity, 0)::text AS "reservationTotal"
    FROM "StoreProduct" p
    LEFT JOIN outstanding r ON r."storeProductId" = p.id
    WHERE p."reservedStock" <> COALESCE(r.quantity, 0)
    ORDER BY p.id
    LIMIT 100`;
}
