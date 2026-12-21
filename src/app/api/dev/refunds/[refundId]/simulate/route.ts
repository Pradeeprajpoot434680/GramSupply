import { paymentSimulation } from "@/config/environment";
import { z } from "zod";
import { requireAnyRole } from "@/lib/authorization";
import { privateRead } from "@/lib/private-api";
import { jsonBody, sameOrigin } from "@/lib/checkout-api";
import { missing } from "@/lib/trade";
import { simulateRefund } from "@/modules/payments/refunds";
export function POST(
  request: Request,
  { params }: { params: Promise<{ refundId: string }> },
) {
  return privateRead(async () => {
    if (!paymentSimulation()) missing("Refund simulator");
    sameOrigin(request);
    const { outcome } = z
      .object({ outcome: z.string() })
      .strict()
      .parse(await jsonBody(request));
    await simulateRefund(
      await requireAnyRole(["SHOPKEEPER", "ADMIN"]),
      (await params).refundId,
      outcome,
    );
    return { updated: true };
  });
}
