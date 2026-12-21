import { requireRole } from "@/lib/authorization";
import { privateRead } from "@/lib/private-api";
import { getCheckout } from "@/modules/checkout/service";
export function GET(
  _request: Request,
  { params }: { params: Promise<{ checkoutId: string }> },
) {
  return privateRead(async () =>
    getCheckout(await requireRole("SHOPKEEPER"), (await params).checkoutId),
  );
}
