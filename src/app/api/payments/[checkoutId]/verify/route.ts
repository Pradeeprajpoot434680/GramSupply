import { privateRead } from "@/lib/private-api";
import { requireRole } from "@/lib/authorization";
import { sameOrigin, jsonBody } from "@/lib/checkout-api";
import { verifyRazorpay } from "@/modules/payments/razorpay";
export function POST(
  request: Request,
  { params }: { params: Promise<{ checkoutId: string }> },
) {
  return privateRead(async () => {
    sameOrigin(request);
    return verifyRazorpay(
      await requireRole("SHOPKEEPER"),
      (await params).checkoutId,
      await jsonBody(request),
    );
  });
}
