import { requireAnyRole } from "@/lib/authorization";
import { privateRead } from "@/lib/private-api";
import { readDocument } from "@/modules/deliveries/partners";
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const result = await readDocument(
      await requireAnyRole(["ADMIN", "DELIVERY_PERSON"]),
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
