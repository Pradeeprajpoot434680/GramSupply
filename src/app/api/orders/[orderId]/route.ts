import { privateRead } from "@/lib/private-api";
import { requireAnyRole } from "@/lib/authorization";
import { getOrder } from "@/modules/orders/service";
export function GET(
  _request: Request,
  { params }: { params: Promise<{ orderId: string }> },
) {
  return privateRead(async () => {
    return getOrder(
      await requireAnyRole(["SHOPKEEPER", "WHOLESALER", "ADMIN"]),
      (await params).orderId,
    );
  });
}
