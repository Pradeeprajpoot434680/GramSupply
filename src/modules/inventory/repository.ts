import { db } from "@/lib/db";
import { idSchema, pageQuery, pagination, type Query } from "@/lib/trade";
import { ownedStore } from "@/modules/stores/repository";
import { storeListing } from "@/modules/store-products/repository";
export async function inventoryHistory(
  ownerId: string,
  storeId: string,
  query: Query,
  listingId?: string,
) {
  const store = await ownedStore(ownerId, storeId);
  const id = listingId ? idSchema.parse(listingId) : undefined;
  if (id) await storeListing(store.id, id);
  const { page, pageSize, skip } = pageQuery(query);
  const where = { storeProductId: id, listing: { storeId: store.id } };
  const [items, total] = await Promise.all([
    db.inventoryMovement.findMany({
      where,
      skip,
      take: pageSize,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      include: {
        listing: { select: { product: { select: { name: true, sku: true } } } },
      },
    }),
    db.inventoryMovement.count({ where }),
  ]);
  return { items, pagination: pagination(page, pageSize, total) };
}
