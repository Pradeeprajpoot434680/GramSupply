import { privateRead } from "@/lib/private-api";
import { requireRole } from "@/lib/authorization";
import { sameOrigin } from "@/lib/checkout-api";
import { adminRetryRefund } from "@/modules/payments/refunds";
export function POST(
  request: Request,
  { params }: { params: Promise<{ refundId: string }> },
) {
  return privateRead(async () => {
    sameOrigin(request);
    await adminRetryRefund(await requireRole("ADMIN"), (await params).refundId);
    return { updated: true };
  });
}
