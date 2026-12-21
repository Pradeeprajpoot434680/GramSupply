import { privateRead } from "@/lib/private-api";
import { requireRole } from "@/lib/authorization";
import { jsonBody, sameOrigin } from "@/lib/checkout-api";
import { updateOrder } from "@/modules/orders/service";
export function POST(
  request: Request,
  { params }: { params: Promise<{ orderId: string }> },
) {
  return privateRead(async () => {
    sameOrigin(request);
    const values = request.headers
      .get("content-type")
      ?.includes("application/json")
      ? await jsonBody(request)
      : {};
    const input = typeof values === "object" && values ? values : {};
    return {
      refundId: await updateOrder(
        await requireRole("WHOLESALER"),
        (await params).orderId,
        { ...input, action: "advance", expectedStatus: "PACKED" },
      ),
    };
  });
}
