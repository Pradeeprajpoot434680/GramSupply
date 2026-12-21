import { privateRead } from "@/lib/private-api";
import { requireRole } from "@/lib/authorization";
import { getOrder } from "@/modules/orders/service";
export function GET(
  _request: Request,
  { params }: { params: Promise<{ orderId: string }> },
) {
  return privateRead(async () => {
    return getOrder(await requireRole("WHOLESALER"), (await params).orderId);
  });
}
