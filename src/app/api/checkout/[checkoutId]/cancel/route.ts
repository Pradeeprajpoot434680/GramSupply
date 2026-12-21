import { privateRead } from "@/lib/private-api";
import { requireRole } from "@/lib/authorization";
import { sameOrigin } from "@/lib/checkout-api";
import { cancelCheckout } from "@/modules/checkout/service";
export function POST(
  request: Request,
  { params }: { params: Promise<{ checkoutId: string }> },
) {
  return privateRead(async () => {
    sameOrigin(request);
    await cancelCheckout(
      await requireRole("SHOPKEEPER"),
      (await params).checkoutId,
    );
    return { cancelled: true };
  });
}
