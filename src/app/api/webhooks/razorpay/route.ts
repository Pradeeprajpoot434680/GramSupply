import { privateRead } from "@/lib/private-api";
import { handleRazorpayWebhook } from "@/modules/payments/razorpay";
import { boundedBody } from "@/lib/checkout-api";
export function POST(request: Request) {
  return privateRead(async () => {
    const body = await boundedBody(request, 256_000);
    await handleRazorpayWebhook(
      body,
      request.headers.get("x-razorpay-signature"),
      request.headers.get("x-razorpay-event-id"),
    );
    return { received: true };
  });
}
