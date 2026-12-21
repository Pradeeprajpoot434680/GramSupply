import { requireRole } from "@/lib/authorization";
import { privateRead } from "@/lib/private-api";
import { savedListings } from "@/modules/wishlist/service";
export function GET(request: Request) {
  return privateRead(async () =>
    savedListings(
      await requireRole("SHOPKEEPER"),
      Object.fromEntries(new URL(request.url).searchParams),
    ),
  );
}
