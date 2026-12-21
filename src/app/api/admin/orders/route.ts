import { privateRead } from "@/lib/private-api";
import { requireRole } from "@/lib/authorization";
import { orderList } from "@/modules/orders/service";
export function GET(request: Request) {
  return privateRead(async () => {
    return orderList(
      await requireRole("ADMIN"),
      Object.fromEntries(new URL(request.url).searchParams),
    );
  });
}
