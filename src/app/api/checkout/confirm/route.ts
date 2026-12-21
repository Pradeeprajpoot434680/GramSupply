import { requireRole } from "@/lib/authorization";
import { privateRead } from "@/lib/private-api";
import { jsonBody, sameOrigin } from "@/lib/checkout-api";
import { confirmCheckout, getCheckout } from "@/modules/checkout/service";
export function POST(request: Request) {
  return privateRead(async () => {
    sameOrigin(request);
    const actor = await requireRole("SHOPKEEPER");
    const { id } = await confirmCheckout(actor, await jsonBody(request));
    return getCheckout(actor, id);
  }, "checkout");
}
