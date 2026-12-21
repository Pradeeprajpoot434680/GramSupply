import { privateRead } from "@/lib/private-api";
import { requireRole } from "@/lib/authorization";
import { sameOrigin } from "@/lib/checkout-api";
import { reconcilePayment } from "@/modules/payments/razorpay";
export function POST(
  request: Request,
  { params }: { params: Promise<{ paymentId: string }> },
) {
  return privateRead(async () => {
    sameOrigin(request);
    return reconcilePayment(
      await requireRole("ADMIN"),
      (await params).paymentId,
    );
  });
}
