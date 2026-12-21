import { privateRead } from "@/lib/private-api";
import { requireRole } from "@/lib/authorization";
import { orderList, shopkeeperOrderPage } from "@/modules/orders/service";
export function GET(request: Request) {
  return privateRead(async () => {
    const actor = await requireRole("SHOPKEEPER");
    const query = Object.fromEntries(new URL(request.url).searchParams);
    return query.cursor === undefined
      ? orderList(actor, query)
      : shopkeeperOrderPage(actor, query);
  }, "orders");
}
