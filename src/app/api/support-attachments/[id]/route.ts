import { requireAuth } from "@/lib/authorization";
import { privateRead } from "@/lib/private-api";
import { readSupportAttachment } from "@/modules/support/attachments";
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const image = await readSupportAttachment(
      await requireAuth(),
      (await params).id,
    );
    return new Response(image.body, {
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
