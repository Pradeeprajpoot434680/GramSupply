import { isLocalApplication } from "@/config/environment";
import { requireRole } from "@/lib/authorization";
import { privateRead } from "@/lib/private-api";
import { sameOrigin, jsonBody } from "@/lib/checkout-api";
import { missing } from "@/lib/trade";
import { recordLocation } from "@/modules/deliveries/lifecycle";
export function POST(
  request: Request,
  { params }: { params: Promise<{ deliveryId: string }> },
) {
  return privateRead(async () => {
    if (!isLocalApplication()) missing("Location simulator");
    sameOrigin(request);
    const actor = await requireRole("DELIVERY_PERSON");
    await recordLocation(
      actor,
      await jsonBody(request),
      (await params).deliveryId,
    );
    return { updated: true };
  });
}
