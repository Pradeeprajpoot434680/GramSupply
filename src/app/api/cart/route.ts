import { requireRole } from "@/lib/authorization";
import { privateRead } from "@/lib/private-api";
import { validateCart } from "@/modules/cart/service";
export function GET() {
  return privateRead(async () => validateCart(await requireRole("SHOPKEEPER")));
}
