import { requireRole } from "@/lib/authorization";
import { privateRead } from "@/lib/private-api";
import { validateCart } from "@/modules/cart/service";
export function GET() {
  return privateRead(async () => {
    const { groups, pricing, count, ready } = await validateCart(
      await requireRole("SHOPKEEPER"),
    );
    return {
      pricing,
      count,
      ready,
      groups: groups.map(({ store, pricing, ready, minimumRemaining }) => ({
        store,
        pricing,
        ready,
        minimumRemaining,
      })),
    };
  });
}
