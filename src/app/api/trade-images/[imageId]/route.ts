import { requireAuth } from "@/lib/authorization";
import { safeError } from "@/lib/errors";
import {
  readTradeImage,
  signedPublicTradeImage,
} from "@/modules/storage/service";
export async function GET(
  request: Request,
  { params }: { params: Promise<{ imageId: string }> },
) {
  try {
    const actor = await requireAuth();
    const { imageId } = await params;
    if (new URL(request.url).searchParams.get("signed") === "1") {
      return new Response(null, {
        status: 307,
        headers: {
          Location: await signedPublicTradeImage(actor, imageId),
          "Cache-Control": "private, no-store",
        },
      });
    }
    const image = await readTradeImage(actor, imageId);
    return new Response(image.body, {
      headers: {
        "content-type": "image/webp",
        "cache-control":
          actor.role === "SHOPKEEPER"
            ? "private, no-store"
            : "private, max-age=300",
        vary: "Cookie, Authorization",
      },
    });
  } catch (error) {
    const { code } = safeError(error);
    return new Response(null, {
      status:
        code === "UNAUTHENTICATED"
          ? 401
          : code === "INTERNAL_ERROR"
            ? 502
            : 404,
      headers: { "cache-control": "private, no-store" },
    });
  }
}
