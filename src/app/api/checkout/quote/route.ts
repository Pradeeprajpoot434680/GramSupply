import { requireRole } from "@/lib/authorization";
import { jsonBody } from "@/lib/checkout-api";
import { privateRead } from "@/lib/private-api";
import { quoteCheckout } from "@/modules/checkout/service";
import { idSchema } from "@/lib/trade";
import { z } from "zod";
export function POST(request: Request) {
  return privateRead(async () => {
    const actor = await requireRole("SHOPKEEPER");
    const { addressId } = z
      .object({ addressId: idSchema })
      .strict()
      .parse(await jsonBody(request));
    return quoteCheckout(actor, addressId);
  });
}
