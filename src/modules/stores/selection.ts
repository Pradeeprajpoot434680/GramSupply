import { cookies } from "next/headers";
import { db } from "@/lib/db";
export const selectedStoreCookie = "gramsupply-store";
export async function sellerSelection(ownerId: string) {
  const cookie = (await cookies()).get(selectedStoreCookie)?.value;
  const stores = await db.store.findMany({
    where: { ownerId },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
  return {
    stores,
    selected: stores.find((store) => store.id === cookie)?.id ?? stores[0]?.id,
  };
}
