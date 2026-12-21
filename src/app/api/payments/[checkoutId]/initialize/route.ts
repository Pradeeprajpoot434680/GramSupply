import { privateRead } from "@/lib/private-api";
import { requireRole } from "@/lib/authorization";
import { sameOrigin } from "@/lib/checkout-api";
import { initializePayment } from "@/modules/payments/initialize";
export function POST(
  request: Request,
  { params }: { params: Promise<{ checkoutId: string }> },
) {
  return privateRead(async () => {
    sameOrigin(request);
    return initializePayment(
      await requireRole("SHOPKEEPER"),
      (await params).checkoutId,
    );
  });
}
