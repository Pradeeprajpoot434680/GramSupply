import { privateRead } from "@/lib/private-api";
import { requireRole } from "@/lib/authorization";
import { sameOrigin } from "@/lib/checkout-api";
import { retryPayment } from "@/modules/payments/service";
export function POST(
  request: Request,
  { params }: { params: Promise<{ checkoutId: string }> },
) {
  return privateRead(async () => {
    sameOrigin(request);
    return retryPayment(
      await requireRole("SHOPKEEPER"),
      (await params).checkoutId,
    );
  });
}
