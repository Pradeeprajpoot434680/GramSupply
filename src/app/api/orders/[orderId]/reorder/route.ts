import { privateRead } from "@/lib/private-api";
import { requireRole } from "@/lib/authorization";
import { sameOrigin } from "@/lib/checkout-api";
import { reorder } from "@/modules/orders/service";
export function POST(
  request: Request,
  { params }: { params: Promise<{ orderId: string }> },
) {
  return privateRead(async () => {
    sameOrigin(request);
    return reorder(await requireRole("SHOPKEEPER"), (await params).orderId);
  });
}
