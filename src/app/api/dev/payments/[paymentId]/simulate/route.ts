import { z } from "zod";
import { requireRole } from "@/lib/authorization";
import { privateRead } from "@/lib/private-api";
import { jsonBody, sameOrigin } from "@/lib/checkout-api";
import { db } from "@/lib/db";
import { idSchema, missing } from "@/lib/trade";
import { simulatorEnabled } from "@/modules/checkout/service";
import { simulatePayment } from "@/modules/payments/service";
export function POST(
  request: Request,
  { params }: { params: Promise<{ paymentId: string }> },
) {
  return privateRead(async () => {
    if (!simulatorEnabled()) missing("Payment simulator");
    sameOrigin(request);
    const actor = await requireRole("SHOPKEEPER");
    const payment =
      (await db.payment.findFirst({
        where: {
          id: idSchema.parse((await params).paymentId),
          userId: actor.id,
          provider: "LOCAL_SIMULATOR",
        },
      })) ?? missing("Payment");
    const { outcome } = z
      .object({ outcome: z.string() })
      .strict()
      .parse(await jsonBody(request));
    await simulatePayment(actor, payment.checkoutId, outcome);
    return { checkoutId: payment.checkoutId };
  });
}
