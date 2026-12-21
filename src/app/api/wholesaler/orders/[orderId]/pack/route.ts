import { privateRead } from "@/lib/private-api";
import { requireRole } from "@/lib/authorization";
import { sameOrigin } from "@/lib/checkout-api";
import { updateOrder } from "@/modules/orders/service";
export function POST(
  request: Request,
  { params }: { params: Promise<{ orderId: string }> },
) {
  return privateRead(async () => {
    sameOrigin(request);
    return {
      refundId: await updateOrder(
        await requireRole("WHOLESALER"),
        (await params).orderId,
        { action: "advance", expectedStatus: "PROCESSING" },
      ),
    };
  });
}
