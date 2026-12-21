import { privateRead } from "@/lib/private-api";
import { requireAnyRole } from "@/lib/authorization";
import { sameOrigin, jsonBody } from "@/lib/checkout-api";
import { updateOrder } from "@/modules/orders/service";
export function POST(
  request: Request,
  { params }: { params: Promise<{ orderId: string }> },
) {
  return privateRead(async () => {
    sameOrigin(request);
    const values = await jsonBody(request);
    const input = typeof values === "object" && values ? values : {};
    return {
      refundId: await updateOrder(
        await requireAnyRole(["SHOPKEEPER", "WHOLESALER", "ADMIN"]),
        (await params).orderId,
        { ...input, action: "cancel" },
      ),
    };
  });
}
