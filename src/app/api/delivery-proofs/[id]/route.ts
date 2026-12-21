import { requireAnyRole } from "@/lib/authorization";
import { privateRead } from "@/lib/private-api";
import { readDeliveryProof } from "@/modules/deliveries/proofs";
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const result = await readDeliveryProof(
      await requireAnyRole([
        "ADMIN",
        "DELIVERY_PERSON",
        "SHOPKEEPER",
        "WHOLESALER",
      ]),
      (await params).id,
    );
    return new Response(result.body, {
      headers: {
        "Content-Type": "image/webp",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return privateRead(async () => {
      throw error;
    });
  }
}
