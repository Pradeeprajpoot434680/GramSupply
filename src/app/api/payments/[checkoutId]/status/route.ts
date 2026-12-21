import { privateRead } from "@/lib/private-api";
import { requireRole } from "@/lib/authorization";
import { getCheckout } from "@/modules/checkout/service";
export function GET(
  _request: Request,
  { params }: { params: Promise<{ checkoutId: string }> },
) {
  return privateRead(async () => {
    return (
      await getCheckout(
        await requireRole("SHOPKEEPER"),
        (await params).checkoutId,
      )
    ).paymentByCheckout[0];
  });
}
