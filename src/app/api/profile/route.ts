import { profileImage } from "@/modules/storage/service";
import { requireAuth } from "@/lib/authorization";
import { safeError } from "@/lib/errors";
import { privateProfile } from "@/modules/users/repository";

export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const user = await requireAuth();
    return Response.json(
      {
        success: true,
        data: {
          user,
          profile: await privateProfile(user),
          imageUrl: await profileImage(user.id),
        },
        message: "Profile loaded.",
      },
      { headers },
    );
  } catch (error) {
    const details = safeError(error);
    const status =
      details.code === "UNAUTHENTICATED"
        ? 401
        : details.code === "FORBIDDEN"
          ? 403
          : 500;
    return Response.json(
      { success: false, error: details },
      { status, headers },
    );
  }
}
